import os
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

# Database configuration - defaults to PostgreSQL container setup
DATABASE_URL = os.getenv(
    "DATABASE_URL", 
    "postgresql://postgres:postgres@db:5432/uptimedb"
)

# Create SQLAlchemy engine
engine = create_engine(
    DATABASE_URL,
    # Postgres handles connection pool automatically. Adjust values if needed
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20
)

# SessionLocal class will create database sessions
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Declarative base model class
Base = declarative_base()

# Dependency to yield database sessions in FastAPI routes
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
