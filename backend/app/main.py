import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends, HTTPException, status, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from typing import List

from .database import engine, Base, SessionLocal, get_db
from .models import Url, HealthCheck
from .schemas import UrlCreate, Url as UrlSchema, HealthCheck as HealthCheckSchema, UrlStatus
from .worker import check_all_urls, run_check_all_urls_sync
from apscheduler.schedulers.background import BackgroundScheduler

def seed_database(db: Session):
    """
    Populate database with sample URLs on initial start.
    Includes both healthy and unhealthy examples.
    """
    if db.query(Url).count() == 0:
        sample_urls = [
            "https://example.com",
            "https://www.google.com",
            "https://invalid-domain-that-does-not-exist-12345.com"
        ]
        for url_str in sample_urls:
            db.add(Url(url=url_str))
        db.commit()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # 1. Create database tables automatically if they don't exist
    Base.metadata.create_all(bind=engine)
    
    # 2. Seed default data if database is empty
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()

    # 3. Initialize background scheduler for periodic checks (every 60s)
    scheduler = BackgroundScheduler()
    scheduler.add_job(run_check_all_urls_sync, "interval", seconds=60, id="uptime_check_job")
    scheduler.start()

    # 4. Trigger a check round immediately in the background so the UI has immediate data
    asyncio.create_task(check_all_urls())

    yield

    # 5. Clean up and shut down scheduler on application exit
    scheduler.shutdown()

app = FastAPI(
    title="Uptime Monitoring API",
    description="MVP API to monitor registered URLs and view history",
    version="1.0.0",
    lifespan=lifespan
)

# Set up CORS middleware to allow development outside docker network
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Endpoint 1: Register a new URL
@app.post("/api/urls", response_model=UrlSchema, status_code=status.HTTP_201_CREATED)
def register_url(url_in: UrlCreate, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    db_url = db.query(Url).filter(Url.url == url_in.url).first()
    if db_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, 
            detail="URL is already registered for monitoring."
        )
    
    new_url = Url(url=url_in.url)
    db.add(new_url)
    db.commit()
    db.refresh(new_url)

    # Trigger a background check for the new URL immediately so user doesn't wait
    background_tasks.add_task(check_all_urls)
    
    return new_url

# Endpoint 2: List all monitored URLs
@app.get("/api/urls", response_model=List[UrlSchema])
def list_urls(db: Session = Depends(get_db)):
    return db.query(Url).order_by(Url.created_at.desc()).all()

# Endpoint 3: Get health check history for a URL
@app.get("/api/urls/{id}/checks", response_model=List[HealthCheckSchema])
def get_url_checks(id: int, limit: int = 50, db: Session = Depends(get_db)):
    db_url = db.query(Url).filter(Url.id == id).first()
    if not db_url:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="URL not found"
        )
    
    return db.query(HealthCheck)\
        .filter(HealthCheck.url_id == id)\
        .order_by(HealthCheck.checked_at.desc())\
        .limit(limit)\
        .all()

# Endpoint 4: Get latest status for all monitored URLs
@app.get("/api/status", response_model=List[UrlStatus])
def get_all_status(db: Session = Depends(get_db)):
    urls = db.query(Url).order_by(Url.created_at.desc()).all()
    results = []

    for url in urls:
        latest_check = db.query(HealthCheck)\
            .filter(HealthCheck.url_id == url.id)\
            .order_by(HealthCheck.checked_at.desc())\
            .first()
        
        results.append(
            UrlStatus(
                id=url.id,
                url=url.url,
                created_at=url.created_at,
                last_checked_at=latest_check.checked_at if latest_check else None,
                last_status_code=latest_check.status_code if latest_check else None,
                last_response_time_ms=latest_check.response_time_ms if latest_check else None,
                is_up=latest_check.is_up if latest_check else None
            )
        )
    
    return results
