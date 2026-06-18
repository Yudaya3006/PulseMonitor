# Development Walkthrough

This document maps out the engineering decisions, implementation steps, debugging workflows, and testing procedures followed during the creation of the PulseMonitor MVP system.

---

## 1. Initial Architecture Decisions

The system is designed as a lightweight, self-contained uptime monitoring dashboard that can be launched instantly with a single command. The architectural decisions are as follows:

*   **FastAPI Backend**: Chosen for its native asynchronous capabilities, speed, and automatic Swagger documentation. Uptime monitoring is an I/O-heavy operation, making Python's async ecosystem (`httpx` + `asyncio`) a perfect fit.
*   **APScheduler (Embedded)**: To keep deployment simple and avoid the overhead of setting up Redis, Celery, or external worker queues, an in-process `BackgroundScheduler` is used to run the 60-second ping loop on a background thread.
*   **PostgreSQL**: Selected as the reliable, production-ready relational database to log URL registrations and health check histories with proper constraints and indexes.
*   **React + Vite Frontend (SPA)**: Employed to build a fast, reactive single-page app without full-stack hydration frameworks.
*   **Vanilla CSS**: Used rather than CSS/utility frameworks to design a highly customized, sleek, responsive dark-themed glassmorphism interface.
*   **Nginx Reverse Proxy**: Used in the frontend container to serve the static frontend bundle while acting as a reverse proxy, mapping all `/api` traffic to the backend container to solve CORS issues in production.

---

## 2. Backend Implementation Steps

The backend service is structured modularly within the `backend/app/` folder:

1.  **Database Connection (`database.py`)**: Defined using SQLAlchemy engine setup with connection pooling. Used database URL environment variables to remain cloud-ready.
2.  **SQL declarative models (`models.py`)**:
    *   `Url`: Primary catalog of monitored services with a unique constraint on the URL string.
    *   `HealthCheck`: Historical check logs referencing `Url` with a cascade deletion trigger, storing status codes, response time (ms), timestamp, and binary up status.
3.  **Validation Schemas (`schemas.py`)**: Created Pydantic models for URL creation (enforcing `http://` or `https://` prefix checks via custom validators), health check reads, and aggregated status endpoints.
4.  **Route Handlers (`main.py`)**:
    *   `POST /api/urls`: Registers a URL. Immediately schedules a background ping check task using FastAPI's `BackgroundTasks` so the user does not see a long loading state.
    *   `GET /api/urls`: Lists all monitors.
    *   `GET /api/urls/{id}/checks`: Fetches up to 50 historical logs for a given monitor, ordered by the most recent checks.
    *   `GET /api/status`: Aggregates the last health check record for every monitored URL to feed the frontend table in one request.
5.  **FastAPI Lifespan Setup**: Implemented an async lifespan context manager to automatically create tables, run database seeding if empty, and manage the lifecycle of the scheduler.

---

## 3. Frontend Implementation Steps

The frontend app resides in the `frontend` folder and was initialized using Vite:

1.  **Layout Structure (`App.jsx`)**: Designed a clean layout wrapping:
    *   A header section with status indicators.
    *   A dashboard KPIs section displaying total monitors, online count, offline count, and pending checks.
    *   An input form to add URLs with immediate status feedback.
    *   A table displaying the URL endpoints, statuses, status codes, latencies, relative times, and actions.
2.  **API Integration**: Configured stateful hooks (`useState`, `useEffect`) to fetch latest status endpoints, handle forms, and update states smoothly.
3.  **Autorefresh Loop**: Enabled a `setInterval` hook fetching `/api/status` every 10 seconds to keep metrics updated.
4.  **History Logs Overlay**: Implemented a modal popup rendering the health check list, querying records dynamically on click and showing a loading indicator.
5.  **Design and Styles (`App.css` / `index.css`)**: Implemented a glassmorphic dashboard using HSL color variables, background gradients, backdrop filters, custom scrollbars, and pulsing/glowing keyframe animations for status dots.

---

## 4. Dockerization Process

The application is containerized into three logical services inside the root [docker-compose.yml](file:///c:/Users/chell/OneDrive/Desktop/uptime%20monitor/docker-compose.yml):

1.  **Database Service (`db`)**: Runs `postgres:15-alpine` with an integrated healthcheck checking SQL readiness. Binds database state to a local Docker volume.
2.  **Backend Service (`backend`)**: Uses a slim Python base image, installs system libraries (`libpq-dev`, `gcc`), installs package requirements, copies source code, and runs Uvicorn exposing port 8000. Depends on the database being healthy.
3.  **Frontend Service (`frontend`)**: Uses a multi-stage Docker build:
    *   *Build Phase*: Node 18 Alpine installs packages and compiles static assets via Vite.
    *   *Serve Phase*: Nginx Alpine copies built static HTML/JS/CSS assets to Nginx default paths and copies a custom `nginx.conf` that acts as a proxy, mapping `/api` requests to `http://backend:8000/api`. Exposes port 80.

---

## 5. Monitoring Worker Implementation

The background checking worker is written inside [worker.py](file:///c:/Users/chell/OneDrive/Desktop/uptime%20monitor/backend/app/worker.py):

*   **Concurrency**: Queries the database to retrieve all registered URLs. Instead of pinging them sequentially, it wraps each call in an async task and executes them concurrently using `asyncio.gather(*tasks, return_exceptions=True)`.
*   **Ping Functionality**:
    *   Uses `httpx.AsyncClient(timeout=10.0, follow_redirects=True)` for network requests.
    *   Measures elapsed wall time using `time.perf_counter()` to obtain sub-millisecond precision, converting to integer milliseconds.
    *   Catches request anomalies (like DNS resolution failure or network timeout) and logs them as offline (`is_up = False`, code `None`).
*   **Scheduler Integration**: Exposes `run_check_all_urls_sync()`, which runs the async tasks using `asyncio.run(check_all_urls())`. This is registered in FastAPI `lifespan` inside `main.py` using `BackgroundScheduler.add_job` with a 60-second interval.

---

## 6. Debugging Process

Several bugs were identified and fixed during local development:

*   **No event loop on startup**: Fixed by wrapping the immediate startup check in `asyncio.create_task()` in the lifespan function rather than running async methods directly prior to event loop start.
*   **JSON parsing exceptions**: Resolved by updating the frontend to verify `Content-Type` headers before calling `response.json()`.
*   **Unstable default seeding**: Swapped out the rate-limited external sandbox URL for `https://www.google.com` and `https://invalid-domain-that-does-not-exist-12345.com` to prevent false offline dashboards.
*   **Timezone offset offsets**: Configured all database datetime columns to be timezone-aware (`DateTime(timezone=True)`) and changed Python datetime generation to use UTC timezone-aware values (`datetime.now(timezone.utc)`).

---

## 7. Testing Performed

Manual and database validation testing was executed to confirm correct behavior:

1.  **Dashboard Load**: Verified that seeding works and Google/Example.com show "Online" status codes.
2.  **Add Target**: Tested adding a new endpoint `https://github.com`. Observed an immediate background check call (triggered via FastAPI `BackgroundTasks`) and instant dashboard updates.
3.  **Invalid Domain**: Tested adding `https://invalid-domain-that-does-not-exist-12345.com`. Observed "Offline" status code (`—`) and latency measurement.
4.  **Autorefresh**: Checked console logs to verify that `/api/status` is hit every 10 seconds.
5.  **Database Inspection**: Executed SQL checks inside the database container to verify records are written correctly with appropriate foreign keys and indexes.

---

## 8. Final Validation Checklist

*   [x] PostgreSQL database initializes and updates schemas automatically.
*   [x] Standard URLs are seeded automatically on first run.
*   [x] Background scheduler triggers concurrent uptime checks every 60 seconds.
*   [x] Frontend handles network issues and displays clear reconnect banners.
*   [x] Adding a URL triggers a background ping task immediately.
*   [x] History logs modal correctly loads and displays up to 50 health checks.
*   [x] Database schema uses timezone-aware timestamps.
*   [x] Nginx reverse-proxies API requests, eliminating CORS concerns.
*   [x] Docker Compose starts database, backend, and frontend containers without errors.
