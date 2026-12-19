# TraceMind Internal AI Service (`apps/ai`)

Internal Python FastAPI + Google Gen AI (`google-genai`) service providing the foundational AI infrastructure boundary for TraceMind.

> **Security Notice:** This service is strictly internal. Never expose port `8000` to the public internet in production, and never expose `GEMINI_API_KEY` or `AI_INTERNAL_SERVICE_TOKEN` to Next.js or client browsers.

## Directory Structure

```text
apps/ai/
  app/
    api/
      dependencies.py
      routes/
        health.py          # GET /health/live, GET /health/ready
        intelligence.py    # GET /internal/v1/intelligence/status, POST /internal/v1/intelligence/test
    core/
      config.py            # Pydantic Settings with startup & model validation
      exceptions.py        # Normalized AIErrorCode categories
      logging.py           # Structured JSON logger + secret redaction filter
      security.py          # Constant-time internal token validation + correlation IDs
    prompts/
      __init__.py
      system_prompts.py    # Fixed non-sensitive smoke-test prompt templates
    providers/
      base.py              # Provider-independent AIProvider abstract interface
      gemini.py            # Google Gemini implementation using google-genai SDK
    schemas/
      requests.py
      responses.py
    services/
      intelligence_service.py
    main.py
  tests/
  Dockerfile
  pyproject.toml
  requirements-lock.txt
  .env.example
```

## Setup Instructions

Requirements: **Python 3.11+** (tested locally on Python 3.14.10 and in Docker on `python:3.12-slim`).

### macOS / Linux

```bash
cd "apps/ai"
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -e ".[dev]"
cp .env.example .env
```

### Windows (PowerShell)

```powershell
cd apps\ai
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e ".[dev]"
Copy-Item .env.example .env
```

## Environment Variables

| Variable | Owner | Description | Default |
|---|---|---|---|
| `AI_ENABLED` | NestJS & `apps/ai` | Enables or disables AI infrastructure (`true` / `false`) | `false` |
| `AI_INTERNAL_SERVICE_TOKEN` | NestJS & `apps/ai` | Shared secret (`>= 16` chars required when `AI_ENABLED=true`) | `""` |
| `AI_REQUEST_TIMEOUT_MS` | NestJS & `apps/ai` | End-to-end provider/client request timeout in ms | `30000` |
| `GEMINI_API_KEY` | `apps/ai` only | Google Gemini API credential from Google AI Studio | `""` |
| `GEMINI_MODEL` | `apps/ai` only | Supported Gemini model identifier (e.g. `gemini-2.5-flash`) | `gemini-2.5-flash` |
| `AI_MAX_OUTPUT_TOKENS` | `apps/ai` only | Upper token cap per inference (`1..8192`) | `2048` |
| `AI_MAX_INPUT_CHARS` | `apps/ai` only | Maximum input character guard (`100..50000`) | `4000` |
| `AI_MAX_RETRIES` | `apps/ai` only | Bounded retries for transient failures (`0..5`) | `2` |
| `AI_LOG_LEVEL` | `apps/ai` only | `DEBUG`, `INFO`, `WARNING`, `ERROR` | `INFO` |
| `AI_ALLOW_SMOKE_TEST_IN_PROD` | `apps/ai` only | Keeps `/internal/v1/intelligence/test` off in production by default | `false` |

## Running Locally

From repository root:

```bash
pnpm ai:dev
```

Or directly inside `apps/ai`:

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Then configure the NestJS API `.env` (`apps/api/.env`) with:

```env
AI_ENABLED=true
AI_SERVICE_URL=http://127.0.0.1:8000
AI_INTERNAL_SERVICE_TOKEN=your-matching-secret-min-16-chars
```

## Docker Development

```bash
docker compose up -d --build ai
```

`docker-compose.yml` places `ai` on the internal bridge network `tracemind_internal` using `expose: ["8000"]` (no public host port exposure by default). In-cluster services reach it at `http://ai:8000`.

## Internal Endpoints

- `GET /health/live` — Process liveness check (no Gemini call).
- `GET /health/ready` — Service readiness (`disabled`, `not_configured`, `ready`) without calling Gemini.
- `GET /internal/v1/intelligence/status` — Authenticated (`X-Internal-Service-Token`) diagnostic metadata.
- `POST /internal/v1/intelligence/test` — Authenticated fixed-prompt connectivity smoke test (`extra='forbid'`, disabled in production unless `AI_ALLOW_SMOKE_TEST_IN_PROD=true`).

## Testing & Linting

```bash
pnpm ai:test
pnpm ai:lint
```

## Troubleshooting

- **`AI_INTERNAL_SERVICE_TOKEN must be at least 16 characters`**: Set a random token (`openssl rand -hex 24`) identically in both NestJS (`apps/api/.env`) and `apps/ai/.env` when `AI_ENABLED=true`.
- **`AI_NOT_CONFIGURED`**: `AI_ENABLED=true` is set, but `GEMINI_API_KEY` is still blank.
- **`AI_SERVICE_UNAVAILABLE` in TraceMind UI**: FastAPI is not running or `AI_SERVICE_URL` does not match the running host/port. Core TraceMind attendance, visits, assignments, and analytics continue operating normally.
