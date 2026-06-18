import time
import httpx
import asyncio
import logging
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from .database import SessionLocal
from .models import Url, HealthCheck

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("uptime_monitor_worker")

async def ping_url(url: str) -> dict:
    """
    Pings a given URL and measures the response time.
    Returns a dict with: status_code, response_time_ms, is_up, checked_at.
    """
    start_time = time.perf_counter()
    checked_at = datetime.now(timezone.utc)
    status_code = None
    is_up = False
    headers = {
        "User-Agent": "UptimeMonitorMVP/1.0 (Simple Uptime Monitor; Health-Check Utility)"
    }
    
    try:
        # 10 second timeout for pings
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            response = await client.get(url, headers=headers)
            status_code = response.status_code
            # Standard: 2xx and 3xx codes are considered UP
            is_up = 200 <= status_code < 400
    except httpx.RequestError as exc:
        # Handles connection issues, DNS failures, and timeouts
        logger.warning(f"Connection failure for {url}: {exc}")
        is_up = False
    except Exception as exc:
        # Fallback for unexpected failures
        logger.error(f"Unexpected error pinging {url}: {exc}")
        is_up = False

    end_time = time.perf_counter()
    response_time_ms = int((end_time - start_time) * 1000)

    return {
        "status_code": status_code,
        "response_time_ms": response_time_ms,
        "is_up": is_up,
        "checked_at": checked_at
    }

async def check_all_urls():
    """
    Worker task: retrieves all registered URLs, pings them concurrently,
    and saves the check results in the database.
    """
    db: Session = SessionLocal()
    try:
        urls = db.query(Url).all()
        if not urls:
            logger.info("No URLs registered for monitoring.")
            return

        logger.info(f"Starting ping round for {len(urls)} URLs...")
        
        # Build tasks list to check concurrently
        tasks = [ping_url(u.url) for u in urls]
        results = await asyncio.gather(*tasks, return_exceptions=True)

        for url, result in zip(urls, results):
            if isinstance(result, Exception):
                logger.error(f"Ping exception on URL '{url.url}': {result}")
                check_record = HealthCheck(
                    url_id=url.id,
                    status_code=None,
                    response_time_ms=0,
                    is_up=False,
                    checked_at=datetime.now(timezone.utc)
                )
            else:
                check_record = HealthCheck(
                    url_id=url.id,
                    status_code=result["status_code"],
                    response_time_ms=result["response_time_ms"],
                    is_up=result["is_up"],
                    checked_at=result["checked_at"]
                )
            db.add(check_record)

        db.commit()
        logger.info("Ping round finished and saved to database.")
    except Exception as e:
        logger.error(f"Error in database monitoring worker cycle: {e}")
        db.rollback()
    finally:
        db.close()

def run_check_all_urls_sync():
    """
    Synchronous wrapper for scheduling checks in background thread.
    """
    asyncio.run(check_all_urls())
