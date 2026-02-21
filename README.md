# Incremental Data Sync CDC

Production-ready, containerized backend service for exporting user data using application-level CDC (timestamp-based change tracking + soft deletes), with per-consumer watermarking.

## Problem Statement

This project solves a common backend/data-engineering problem: synchronizing large tables without repeatedly dumping the entire dataset.

Instead of full-table exports on every run, this service supports:

- one-time full export,
- incremental export (only records changed since last successful export),
- delta export (changed records + change operation type).

Each downstream consumer has its own `consumer_id` and independent watermark.

## Tech Stack

- Node.js 20
- Express
- PostgreSQL 13
- Docker / Docker Compose
- Jest + Supertest

## High-Level Architecture

1. API endpoint receives export request with `X-Consumer-ID`.
2. Service creates an async job and returns `202 Accepted` immediately.
3. Job queries DB using export strategy (full / incremental / delta).
4. Job writes CSV into mounted `output/` directory.
5. On success, job updates the consumer watermark to max exported `updated_at`.
6. On failure, watermark remains unchanged.

## Data Model

### `users`

- `id` BIGSERIAL PRIMARY KEY
- `name` VARCHAR(255) NOT NULL
- `email` VARCHAR(255) NOT NULL UNIQUE
- `created_at` TIMESTAMPTZ NOT NULL
- `updated_at` TIMESTAMPTZ NOT NULL
- `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE

Index:

- `idx_users_updated_at` on `users(updated_at)`

### `watermarks`

- `id` SERIAL PRIMARY KEY
- `consumer_id` VARCHAR(255) NOT NULL UNIQUE
- `last_exported_at` TIMESTAMPTZ NOT NULL
- `updated_at` TIMESTAMPTZ NOT NULL

## Seed Strategy

Seed scripts are auto-executed by PostgreSQL init (`docker-entrypoint-initdb.d`):

- `seeds/001_init.sql`: creates schema + index
- `seeds/002_seed.sql`: idempotent bulk seed

Seed characteristics:

- ~120,000 users inserted on first initialization
- timestamps distributed over ~30 days
- soft deletes around ~2%
- idempotent behavior: re-run does not duplicate rows (only seeds when table is empty)

## API Contract

### `GET /health`

Returns:

```json
{
  "status": "ok",
  "timestamp": "<ISO-8601>"
}
```

### Export endpoints (async)

Required header:

- `X-Consumer-ID: <string>`

Endpoints:

- `POST /exports/full`
- `POST /exports/incremental`
- `POST /exports/delta`

Accepted response:

```json
{
  "jobId": "<uuid>",
  "status": "started",
  "exportType": "full|incremental|delta",
  "outputFilename": "<generated-file>.csv"
}
```

### `GET /exports/watermark`

Header:

- `X-Consumer-ID: <string>`

Responses:

- `200` with `consumerId` + `lastExportedAt`
- `404` when watermark does not exist for that consumer

## Export Semantics

### Full export

- exports all rows where `is_deleted = FALSE`
- CSV columns:
  - `id,name,email,created_at,updated_at,is_deleted`
- watermark updated to max exported `updated_at`

### Incremental export

- exports rows where `updated_at > last_exported_at` and `is_deleted = FALSE`
- same CSV schema as full export

### Delta export

- exports rows where `updated_at > last_exported_at`
- includes deleted rows
- extra first column: `operation`
  - `DELETE` if `is_deleted = TRUE`
  - `INSERT` if `created_at == updated_at`
  - `UPDATE` otherwise
- CSV columns:
  - `operation,id,name,email,created_at,updated_at,is_deleted`

## Logging

Structured JSON logs are emitted for:

- export started (`jobId`, `consumerId`, `exportType`)
- export completed (`jobId`, `rowsExported`, `durationMs`)
- export failed (`jobId`, `error`)

## Failure Handling and Atomicity

- Watermark is updated only after successful CSV write.
- If export fails, job is marked failed and watermark remains unchanged.
- Service includes defensive error handling for DB/client failures.

## Repository Structure

- `src/` application source
  - `app.js` routes
  - `services/exportService.js` async export orchestration
  - `services/csvWriter.js` CSV generation
  - `repositories/*` DB query layer
- `seeds/` schema + seed SQL
- `tests/` unit and integration tests
- `output/` runtime-generated exports (kept empty in repo except `.gitkeep`)
- `.env.example` environment variables template

## Environment Variables

Defined in `.env.example`:

- `PORT`
- `DATABASE_URL`
- `OUTPUT_DIR`

## Run the Project

### With Docker (recommended)

```bash
docker-compose up --build -d
```

Services:

- API: `http://localhost:8080`
- DB: `db:5432` inside compose network

Stop:

```bash
docker-compose down
```

Reset DB volume (fresh seed run):

```bash
docker-compose down -v
docker-compose up --build -d
```

## Quick Verification Commands

### Containers and DB health

```bash
docker-compose ps
```

### Seed and schema checks

```bash
docker-compose exec -T db psql -U user -d mydatabase -c "SELECT COUNT(*) total_users, SUM(CASE WHEN is_deleted THEN 1 ELSE 0 END) soft_deleted FROM users;"
docker-compose exec -T db psql -U user -d mydatabase -c "SELECT MIN(updated_at), MAX(updated_at) FROM users;"
docker-compose exec -T db psql -U user -d mydatabase -c "SELECT indexname FROM pg_indexes WHERE tablename='users' AND indexdef ILIKE '%(updated_at)%';"
```

### API checks

```bash
curl http://localhost:8080/health
curl -X POST -H "X-Consumer-ID: consumer-full" http://localhost:8080/exports/full
curl -X POST -H "X-Consumer-ID: consumer-inc" http://localhost:8080/exports/incremental
curl -X POST -H "X-Consumer-ID: consumer-delta" http://localhost:8080/exports/delta
curl -i -H "X-Consumer-ID: consumer-full" http://localhost:8080/exports/watermark
```

### Log checks

```bash
docker-compose logs app --tail 100
```

## Tests and Coverage

Run inside container:

```bash
docker-compose exec app npm test
```

Current run status:

- All test suites passing
- Coverage > 70% requirement (statement/line threshold satisfied)

## Submission Notes

- Keep `output/` empty before final submission (except `.gitkeep`).
- Do not commit local runtime artifacts (`node_modules`, coverage output, generated CSV files).
- If screenshots are needed, keep only a few important ones in `screenshots/` or submit separately.

## Suggested Improvements (Future Work)

- Persist async job metadata/status via DB table and expose `GET /exports/jobs/:id`
- Stream CSV directly for very large exports
- Move async jobs to worker queue (RabbitMQ/SQS) for horizontal scaling
- Add auth/rate limiting for production API hardening
