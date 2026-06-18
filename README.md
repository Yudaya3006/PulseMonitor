# PulseMonitor - Lightweight Uptime Monitoring System

PulseMonitor is a self-contained, production-ready, lightweight uptime monitoring system. It allows users to register URLs, pings them concurrently every 60 seconds, logs response latency and health status, and displays real-time updates on a modern dark-themed glassmorphism dashboard.

---

## Architecture

The application comprises three services structured in Docker containers:

```
                  +-----------------------------------+
                  |           User Browser            |
                  +-----------------------------------+
                                    |
                                    | HTTP (Port 80)
                                    v
                  +-----------------------------------+
                  |         Frontend Nginx            |
                  |     (Serves React SPA / Dist)     |
                  +-----------------------------------+
                     |                             |
                     | Proxy                       | Static Assets
                     | /api                        v
                     |                      [ index.html ]
                     v                      [ App.jsx / CSS]
                  +-----------------------------------+
                  |           FastAPI App             |
                  |     (Port 8000 / API Endpoints)   |
                  +-----------------------------------+
                     |                             ^
                     | Writes                      | Launches Worker
                     | Logs                        | (APScheduler)
                     v                             |
                  +-----------------------------------+
                  |         PostgreSQL Database       |
                  |         (Port 5432 / DB Engine)   |
                  +-----------------------------------+
```

### Request & Data Flow
1. **Frontend**: A React application built with Vite that is served statically via Nginx on port 80. The browser periodically calls API endpoints through the Nginx reverse proxy (mapping `/api` to the backend).
2. **Backend**: A FastAPI application running on port 8000. It manages URL registrations and serves health states. An embedded scheduler (APScheduler) runs concurrently on a separate thread, executing asynchronous requests to the monitored URLs.
3. **Database**: PostgreSQL 15 stores registered URLs and their health check histories.

---

## Tech Stack

*   **Frontend**: React (SPA), Vite, Vanilla CSS (Modern glassmorphic dark theme, responsive grid layouts).
*   **Backend**: FastAPI, Async HTTPX client, SQLAlchemy ORM, Uvicorn, APScheduler (embedded within the application lifespan).
*   **Database**: PostgreSQL 15 (Alpine).
*   **Containerization**: Docker, Docker Compose, Nginx.

---

## Database Schema

The database contains two tables automatically managed via SQLAlchemy declarative mappings on startup.

### `urls` Table
Stores registered endpoints.
*   `id` (SERIAL, Primary Key)
*   `url` (VARCHAR, Unique, Indexed, Not Null): The registered HTTP/HTTPS address.
*   `created_at` (TIMESTAMP WITH TIME ZONE, Default `NOW()`): Registration timestamp.

### `health_checks` Table
Logs individual ping attempts.
*   `id` (SERIAL, Primary Key)
*   `url_id` (INTEGER, Foreign Key referencing `urls.id` ON DELETE CASCADE, Not Null)
*   `status_code` (INTEGER, Nullable): HTTP status response code (e.g., `200`, `404`). Null if a network/DNS error occurred.
*   `response_time_ms` (INTEGER, Not Null): Time elapsed during request in milliseconds.
*   `is_up` (BOOLEAN, Not Null): Checked based on status codes. Evaluates to `True` for codes `2xx` and `3xx`, and `False` otherwise.
*   `checked_at` (TIMESTAMP WITH TIME ZONE, Default `NOW()`, Indexed): Timestamp of the monitoring ping.

---

## Setup & Run

### Prerequisites
Make sure you have [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/install/) installed.

### One-Line Setup
Navigate to the project root directory and run the following command to build the images and spin up containers:

```bash
docker compose up --build
```

Once the backend container completes startup and tables are initialized, open your web browser and navigate to:
```
http://localhost
```

---

## Verification Steps

To verify the system end-to-end, follow this verification flow:

### Step 1: Access the Dashboard
Open `http://localhost` in your browser. You will see a dark-themed UI titled **PulseMonitor**. If database seeding succeeds, you will immediately see three sample endpoints pre-configured:
*   `https://example.com` (Resolves to **Online** within seconds)
*   `https://www.google.com` (Resolves to **Online** within seconds)
*   `https://invalid-domain-that-does-not-exist-12345.com` (Resolves to **Offline** within seconds)

### Step 2: Add a Healthy Monitor
1. Under **Monitor a New Endpoint**, type the healthy URL: [example.com](https://example.com).
2. Click **Add Monitor**.
3. **Expected Behavior (Online state)**: The new URL will immediately appear in the monitored list as **Online** (within 1-3 seconds, as adding a URL triggers an immediate check task in the background). You will see a green status badge, a `200` HTTP status code, and its latency response time (e.g., `45 ms`).

### Step 3: Add an Unhealthy Monitor
1. Under the input field, type the broken URL: [invalid-domain-that-does-not-exist-12345.com](https://invalid-domain-that-does-not-exist-12345.com).
2. Click **Add Monitor**.
3. **Expected Behavior (Offline state)**: The monitor will display **Offline**. The HTTP status code column will show `—` (representing a `null` code due to DNS or network failure) and a latency value representing the failed attempt time.

### Step 4: Verify Response Time Updates
*   Watch the **Response Time** column. For healthy URLs, it displays the latency in milliseconds.
*   Notice the color indicators: fast response times (<300 ms) are styled in green, while slower latencies are formatted differently, validating latency categorization.

### Step 5: Verify History Tracking
1. Click the **History** button (represented by an edit/pad icon) on the right side of the row for [example.com](https://example.com).
2. A modal overlay will appear showing the list of historical checks, including their status (Up/Down), absolute timestamp, HTTP status code, and latency response time.
3. Close the modal, wait 60 seconds (the background worker cycle), and reopen the modal. You will see a new check record appended at the top of the history list, validating that history tracking is functioning correctly.

---

## API Endpoints

The API is fully documented and structured as follows:

| Method | Path | Purpose | Request Body / Params | Response Summary |
| :--- | :--- | :--- | :--- | :--- |
| **POST** | `/api/urls` | Register a new URL to monitor. | Request Body:<br>`{"url": "https://example.com"}` | **201 Created**:<br>`{"id": 1, "url": "https://example.com", "created_at": "2026-06-18T00:00:00Z"}` |
| **GET** | `/api/urls` | Retrieve all registered URLs. | *None* | **200 OK**:<br>`[{"id": 1, "url": "https://example.com", "created_at": "2026-06-18T00:00:00Z"}]` |
| **GET** | `/api/urls/{id}/checks` | Get health check history for a URL. | Path Parameter: `id`<br>Query Parameter: `limit` (default: 50) | **200 OK**:<br>`[{"id": 1, "url_id": 1, "status_code": 200, "response_time_ms": 45, "is_up": true, "checked_at": "2026-06-18T00:01:00Z"}]` |
| **GET** | `/api/status` | Get latest ping state and details for all URLs. | *None* | **200 OK**:<br>`[{"id": 1, "url": "https://example.com", "created_at": "2026-06-18T00:00:00Z", "last_checked_at": "2026-06-18T00:01:00Z", "last_status_code": 200, "last_response_time_ms": 45, "is_up": true}]` |

---

## Database Verification

To inspect raw database content directly from the PostgreSQL engine:

1.  Access the Postgres interactive shell inside the running database container:
    ```bash
    docker exec -it uptime-monitor-db psql -U postgres -d uptimedb
    ```
2.  Run SQL queries to view registered URLs:
    ```sql
    SELECT * FROM urls;
    ```
3.  Run SQL queries to view the 10 most recent health checks:
    ```sql
    SELECT u.url, h.status_code, h.response_time_ms, h.is_up, h.checked_at 
    FROM health_checks h 
    JOIN urls u ON h.url_id = u.id 
    ORDER BY h.checked_at DESC 
    LIMIT 10;
    ```
4.  Type `\q` and press Enter to exit the PostgreSQL command shell.

---

## Deployment Sketch (AWS Terraform)

### AWS Architecture Summary
To deploy this application to production in a highly available and secure manner on AWS, the following services connect together:
*   **Application Load Balancer (ALB)**: Exposes a single public IP/domain, accepts public HTTP/HTTPS traffic, and routes requests to the Frontend container.
*   **ECS Fargate**: Serves as the serverless container runtime. Two tasks are deployed:
    *   *Frontend Task*: Serves built static React assets via Nginx and proxies api calls to the Backend ALB endpoint.
    *   *Backend Task*: Runs the FastAPI container (with Uvicorn), executing both API routes and running the integrated APScheduler thread.
*   **RDS PostgreSQL**: A fully managed Postgres database instance deployed in private subnets, configured to accept connections only from the Backend ECS Fargate security group.

```
                      +-------------------+
                      |      Internet     |
                      +-------------------+
                                |
                                v
                  +---------------------------+
                  |  Application Load Balancer|
                  +---------------------------+
                     /                     \
                    / HTTP                  \ HTTP /api
                   v                         v
        +-----------------------+   +-----------------------+
        | ECS Fargate Frontend  |   |  ECS Fargate Backend  |
        |  (Nginx Static Files) |   |    (FastAPI API/Jobs) |
        +-----------------------+   +-----------------------+
                                                |
                                                | SQL (Port 5432)
                                                v
                                    +-----------------------+
                                    |     RDS PostgreSQL    |
                                    +-----------------------+
```

### Terraform Example
Below is an illustrative, minimal Terraform configuration displaying the resource structure required to deploy the project database and Fargate services:

```hcl
provider "aws" {
  region = "us-east-1"
}

# 1. Database - Managed RDS PostgreSQL Instance
resource "aws_db_instance" "postgres" {
  allocated_storage    = 20
  engine               = "postgres"
  engine_version       = "15"
  instance_class       = "db.t4g.micro"
  db_name              = "uptimedb"
  username             = "postgres"
  password             = "SecureDBPassword2026!" # Should be injected via Secret Manager in production
  parameter_group_name = "default.postgres15"
  skip_final_snapshot  = true
}

# 2. ECS Cluster & Fargate Task Definitions
resource "aws_ecs_cluster" "main" {
  name = "uptime-monitor-cluster"
}

resource "aws_ecs_task_definition" "app" {
  family                   = "uptime-monitor-task"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "256"
  memory                   = "512"

  container_definitions = jsonencode([
    {
      name      = "backend"
      image     = "YOUR_ECR_REGISTRY/uptime-monitor-backend:latest"
      essential = true
      portMappings = [
        {
          containerPort = 8000
          hostPort      = 8000
        }
      ]
      environment = [
        {
          name  = "DATABASE_URL"
          value = "postgresql://${aws_db_instance.postgres.username}:${aws_db_instance.postgres.password}@${aws_db_instance.postgres.endpoint}/uptimedb"
        }
      ]
    },
    {
      name      = "frontend"
      image     = "YOUR_ECR_REGISTRY/uptime-monitor-frontend:latest"
      essential = true
      portMappings = [
        {
          containerPort = 80
          hostPort      = 80
        }
      ]
    }
  ])
}
```
