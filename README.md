# EvalForge AI — Real-Time Multi-Model Evaluation & Benchmarking Platform

EvalForge AI is a **FastAPI (Python) + React** BYOK workbench for running prompts across multiple LLM providers simultaneously, verifying document-grounded answers, comparing prompt versions across N models, managing reusable prompt templates, tracking performance over time, and exporting CSV, PDF, and JSON backup reports.

## Key Capabilities

- **Overview dashboard** — KPI summary, model comparison bar chart, daily quality trends, recent runs, and provider readiness toggles.
- **Live comparison** — Parallel multi-model evaluation across Google Gemini, OpenAI, Anthropic Claude, and Groq with Markdown/table rendering, token presets (1024 / 2048 / 4096), reference answer checks, and Copy/Raw controls.
- **Batch test suites** — Benchmark up to 15 prompts × 4 models via line, pipe-delimited, CSV, or JSON input with aggregate summaries and CSV export.
- **Document RAG evaluation** — Upload PDF, DOCX, TXT, or Markdown files (up to 10 MB, 20 documents per session), extract and chunk text, retrieve top-K supporting passages, and score faithfulness deterministically.
- **Model leaderboard** — Sortable rankings plus a Quality vs. Latency scatter chart aggregated from your session's recorded runs.
- **Prompt experimentation** — Versioned system instructions (V1, V2, V3...) tested side-by-side across 1–20 models simultaneously.
- **Customizable template library** — Accessible from every page via the top bar, `⌘K` palette, and inline buttons with search, categories, CRUD, duplicate, and reset defaults.
- **Evaluation history & exports** — Search, filter, inspect, re-run, review manually, export CSV/PDF, or back up/restore JSON.
- **Strict BYOK key sessions** — API keys are encrypted in server RAM (AES-256-GCM), scoped to your browser session (`HttpOnly` cookie), never persisted to disk, never returned in full, and auto-expire after your chosen 15 min / 30 min / 1 hr / 2 hr window.
- **Zero-cost local scoring** — Deterministic relevance, completeness, reference overlap, faithfulness, and hallucination-risk scoring with no hidden AI judge calls.

## Running Locally (FastAPI + React)

Requires **Python 3.11+** and **Node.js 22 LTS** (for building/serving the React frontend). No server-side API keys are required—connect your own provider keys in the **AI providers** page after launching.

### 1. Start the FastAPI backend

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

### 2. Start the React frontend (dev server proxies `/api` to FastAPI)

```bash
npm install
npx vite
```

Open `http://localhost:3000`.

### Single-server production mode (FastAPI serving compiled React `dist/`)

```bash
npm install && npm run build
uvicorn backend.main:app --host 0.0.0.0 --port 3000
```

## Production Deployment (Docker — FastAPI + React + PostgreSQL)

```bash
cp .env.example .env   # set POSTGRES_PASSWORD and ENCRYPTION_KEY
docker compose up --build -d
```

- Multi-stage build compiles React (`dist/`) with Node, then runs **Python 3.11 + FastAPI + Uvicorn + Alembic** as a non-root `appuser` on port `3000`.
- Runs **PostgreSQL 16** (`postgres` service) with persistent `postgres_data` volume and automatic `alembic upgrade head` migrations on startup. Falls back to SQLite (`data/evalforge.db`) when `DATABASE_URL` is unset for local development.
- Automatically prunes abandoned session workspaces after `SESSION_RETENTION_DAYS` (default: `30`).
- Includes `/api/health` healthcheck, security headers, CORS (`ALLOWED_ORIGINS`), origin validation, and sliding-window request rate limiting.

### Environment Variables (optional)

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port |
| `DATABASE_URL` | `sqlite:///./data/evalforge.db` | SQLAlchemy database URL (SQLite or PostgreSQL) |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated CORS/CSRF trusted origins |
| `SESSION_RETENTION_DAYS` | `30` | Days before inactive session workspaces are cleaned up |
| `ENCRYPTION_KEY` | *(random per boot)* | Optional secret used to derive the in-memory AES-256-GCM key |
| `VITE_API_BASE_URL` | *(empty — same origin)* | Optional FastAPI base URL when frontend is hosted separately |
