# AI Collaboration Log

This log documents the AI tech stack, the core engineering prompts used during development, and key engineering course corrections encountered while building the PulseMonitor application.

---

## 1. AI Tech Stack

The following AI tools and environments were utilized to assist with the architecture design, codebase generation, debugging, and documentation phases:

*   **Claude Sonnet**: Employed for complex system design, concurrency handling, database schema definition, and resolving asynchronous Python issues.
*   **ChatGPT**: Utilized for rapid prototyping, drafting CSS styling systems, structuring Docker files, and initial query optimization.
*   **antigravity IDE**: Used as the primary editing environment, facilitating real-time context-aware code suggestions, file edits, and codebase navigation.

---

## 2. Core Prompts

Below are the key professional prompts used to guide the AI models during the implementation of the uptime monitoring system.

### Backend FastAPI Service
> **Prompt:**
> "Design a lightweight FastAPI backend for an uptime monitoring system (PulseMonitor). The service must manage registered URLs and execute health pings in the background. Use the FastAPI lifespan context manager to initialize database tables and spin up a background scheduler. All endpoint route handlers should be asynchronous where appropriate, use Dependency Injection for database sessions, and handle CORS to allow communication with a React frontend running on port 80. Structure the project clean and modularly under an `app` directory."

### PostgreSQL Database Layer
> **Prompt:**
> "Write the SQLAlchemy declarative database models for a PostgreSQL backend. We need two tables:
> 1. `urls` containing `id` (primary key), `url` (unique, indexed, string, non-nullable), and `created_at` (timestamp with timezone, defaulting to server-side now).
> 2. `health_checks` containing `id` (primary key), `url_id` (foreign key pointing to `urls.id` with cascade deletion), `status_code` (nullable integer to accommodate network timeouts/DNS failures), `response_time_ms` (integer), `is_up` (boolean), and `checked_at` (timestamp with timezone, indexed).
> Include back-population relationships on both models and configure connection pooling parameters for robustness."

### APScheduler Monitoring Worker
> **Prompt:**
> "Implement a concurrent monitoring worker inside `backend/app/worker.py` that checks all registered URLs. The worker must:
> 1. Retrieve all monitored endpoints from the database.
> 2. Use `httpx.AsyncClient` with a 10-second timeout and follow redirects to perform concurrent HTTP GET requests using `asyncio.gather`.
> 3. Record the latency (response time in milliseconds), status code, and `is_up` status (defined as status code between 200 and 399).
> 4. Gracefully capture request, connection, or DNS errors and log them as `is_up=False` with status code `None`.
> 5. Expose a synchronous entry point wrapping `asyncio.run` so it can be scheduled by an APScheduler `BackgroundScheduler` running in a separate thread every 60 seconds."

### Docker Compose Architecture
> **Prompt:**
> "Create a `docker-compose.yml` file and separate Dockerfiles for a multi-container uptime monitor:
> - Container `db`: Runs PostgreSQL 15 (Alpine) with a healthy test checker using `pg_isready`, persistent volume mounting, and environment variables for login.
> - Container `backend`: Runs a Python 3.11-slim FastAPI backend with system packages for PostgreSQL (`libpq-dev`, `gcc`), depends on the `db` service being healthy, and runs Uvicorn on port 8000.
> - Container `frontend`: Uses a multi-stage build (Node 18 builder to build static assets, Nginx Alpine to serve assets and act as a reverse proxy). Set up Nginx to proxy all `/api/*` traffic to the backend container.
> Ensure all containers support restart policies unless stopped."

### React Frontend Dashboard
> **Prompt:**
> "Write a React frontend dashboard in a single file `App.jsx` using Vite and Vanilla CSS. It must showcase a premium dark-themed glassmorphism aesthetic. Avoid UI framework packages. Implement the following:
> 1. A header displaying the title (PulseMonitor) and system status indicator.
> 2. A stats grid showcasing summary cards (Monitored Services, Online Services, Offline Services, and Pending).
> 3. An input field and button to add new monitors (with client-side URL validation prepending `https://` if missing).
> 4. A main responsive table listing all endpoints, status badges (Online/Offline/Pending with glowing animation indicators), response latency, status codes, relative timestamps (e.g., '3m ago'), and a button to trigger a history modal.
> 5. Establish an auto-refresh timer that fetches the latest statuses every 10 seconds without visual jitter."

### History Modal
> **Prompt:**
> "Create a modal component inside `App.jsx` that overlays the dashboard when clicking the history button on a row. It should query `/api/urls/{id}/checks` to retrieve the latest 50 ping logs for the selected URL. The modal must include:
> - A loading spinner while fetching.
> - A scrollable list displaying each historical check (Uptime badge, absolute date/time, HTTP status code, and response time).
> - Clean modal backdrop styling with glassmorphism, close button handling, and click-away closing.
> - Proper alignment and typography that blends seamlessly with the dark CSS theme."

### Status Monitoring API
> **Prompt:**
> "Write a FastAPI route handler `GET /api/status` that aggregates monitored endpoint data for the frontend dashboard. The API must query all registered URLs, and for each URL, perform an efficient database look-up (or subquery) to retrieve the single most recent `health_checks` record. Construct and return a list of objects containing the URL information combined with the last check's timestamp, status code, latency, and status boolean."

---

## 3. Course Corrections

### Course Correction 1: RuntimeError - No Running Event Loop in Startup Task
*   **Problem:** During application startup, launching the initial monitoring ping check inside the FastAPI lifespan handler crashed with `RuntimeError: no running event loop`.
*   **Root Cause:** The startup lifespan method runs before Uvicorn starts the main ASGI event loop. Calling `asyncio.create_task(check_all_urls())` or executing async operations directly during this phase failed because there was no active event loop running in the execution thread.
*   **Fix Implemented:** Wrapped the immediate startup ping runner in `asyncio.create_task()` within the async lifespan helper, which defers execution until the main event loop is initialized, and utilized `asyncio.run(check_all_urls())` inside the synchronous scheduler wrapper run by the background thread.
*   **Result:** The server starts up smoothly, and immediately runs a concurrent check round in the background as soon as the event loop is active, ensuring the frontend dashboard is pre-populated with fresh status data on the very first page load.

### Course Correction 2: Frontend Dashboard Crash on Non-JSON Response Headers
*   **Problem:** If the backend container crashed, restarted, or Nginx returned a gateway error (e.g., `502 Bad Gateway`), the frontend dashboard failed completely and presented a blank page.
*   **Root Cause:** The frontend `fetch` calls blindly invoked `response.json()` on all backend responses. When Nginx returned standard HTML error pages, the JSON parser crashed with `SyntaxError: Unexpected token < in JSON at position 0`.
*   **Fix Implemented:** Updated `App.jsx` fetch utility handlers to check the `Content-Type` header of responses. They now only execute `response.json()` if the content type includes `application/json`. Otherwise, they fall back to logging or extracting generic status text.
*   **Result:** A robust frontend dashboard that survives backend outages. Instead of throwing fatal JavaScript errors, it displays a user-friendly error banner ("Unable to connect to the backend server. Re-trying...") and continues attempting to reconnect.

### Course Correction 3: False Offline State Alerts Due to Unstable Seed Endpoint
*   **Problem:** The database seeder populated default monitors on startup, but one of the default external endpoints was highly unstable, leading to a constant "Offline" state that looked like a application bug.
*   **Root Cause:** The seeder used an external target endpoint (`https://httpbin.org/status/200` or public sandbox endpoints) that was highly rate-limited, slow, or frequently down, generating false offline reports due to timeout thresholds.
*   **Fix Implemented:** Replaced the unstable default seeder target with a guaranteed stable public URL (`https://www.google.com`) and designated a separate, explicitly invalid domain (`https://invalid-domain-that-does-not-exist-12345.com`) to reliably verify the offline status behavior.
*   **Result:** The application starts up with clear, predictable state indicators (Google and Example.com are consistently Online, whereas the invalid domain is consistently Offline).

### Course Correction 4: Frontend Time Offsets and Negative Durations in Relative Timestamps
*   **Problem:** The dashboard table displayed relative time strings like "-5m ago" or "in 5 hours" for recent pings depending on the client browser's system clock settings.
*   **Root Cause:** The SQLAlchemy models defined database timestamp fields using timezone-naive `DateTime` columns. When Postgres stored the values, it did so without timezone metadata. The serialized JSON timestamps were parsed by the client's browser local timezone offset, creating a mismatch against the server clock.
*   **Fix Implemented:** Refactored the database schema (`models.py`) to use timezone-aware timestamps by changing the column declarations to `DateTime(timezone=True)` and modified the worker and helper scripts to always explicitly record UTC timestamps (`datetime.now(timezone.utc)`).
*   **Result:** The API returns standard ISO-8601 strings with explicit timezone offsets (e.g., `+00:00`), allowing the frontend relative time generator to calculate exact time differences reliably across all user locales.
