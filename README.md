# EvalForge AI — Real-Time Multi-Model Evaluation & Benchmarking Platform

EvalForge AI is a **FastAPI (Python) + React** BYOK workbench for running prompts across multiple LLM providers simultaneously, verifying document-grounded answers, comparing prompt versions across N models, managing reusable prompt templates, tracking performance over time, and exporting CSV, PDF, and JSON backup reports.

## Key Capabilities

- **Overview dashboard** — KPI summary, model comparison bar chart, daily quality trends, recent runs, and provider readiness toggles.
- **Live comparison** — Parallel multi-model evaluation across Google Gemini, OpenAI, Anthropic Claude, and Groq with Markdown/table rendering, token presets (1024 / 2048 / 4096), reference answer checks, and Copy/Raw controls.
- **Batch test suites** — Benchmark up to 15 prompts × 4 models via line, pipe-delimited, CSV, or JSON input with aggregate summaries and CSV export.
- **Document RAG evaluation** — Upload PDF, DOCX, TXT, or Markdown files (up to 10 MB, 20 documents per session), extract and chunk text, retrieve top-K supporting passages, and score faithfulness deterministically. Indexing is capped at the first 60 chunks; if a document is longer, the UI warns that only part of it was indexed (indexed vs. total chunk counts are reported by the API).
- **Model leaderboard** — Sortable rankings plus a Quality vs. Latency scatter chart aggregated from your session's recorded runs.
- **Prompt experimentation** — Versioned system instructions (V1, V2, V3...) tested side-by-side across 1–20 models simultaneously.
- **Customizable template library** — Accessible from every page via the top bar, `⌘K` palette, and inline buttons with search, categories, CRUD, duplicate, and reset defaults.
- **Evaluation history & exports** — Search, filter by type (live, batch, document, experiment), inspect, re-run, review manually, export CSV/PDF, or back up/restore JSON. History is paginated (`limit`/`offset` with `total`/`hasMore`); omitting `limit` returns all matching runs for exports.
- **Anonymous, no sign-up** — EvalForge is for testing and experimenting, so there is no login. Your workspace lives in this browser via a signed `HttpOnly` cookie (refreshed on use, kept for `SESSION_RETENTION_DAYS`); clearing cookies loses it, so export a JSON backup to keep your data. Prompts, documents, and responses are stored in the server database until retention ends or you delete the workspace in Settings.
- **Strict BYOK key sessions** — API keys are encrypted in server RAM (AES-256-GCM), never persisted to disk, never returned in full, and auto-expire after your chosen 15 min / 30 min / 1 hr / 2 hr window. This key TTL is separate from the longer workspace cookie.
- **Zero-cost local scoring** — Deterministic relevance, completeness, reference overlap, faithfulness, and hallucination-risk scoring with no hidden AI judge calls. These are **heuristic (lexical) scores**: without a reference answer the overall score mainly reflects relevance and completeness, not factual correctness, and the UI labels "Leader"/leaderboard rankings accordingly. Use human review for a quality verdict.

## Project Status

EvalForge AI is not deployed publicly yet — there is no live demo link. Run it locally with the steps below, or deploy it with the Docker setup further down. Screenshots will be added once a public deployment is live.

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
npm ci && npm run build
uvicorn backend.main:app --host 0.0.0.0 --port 3000
```

## Production Deployment (Docker — FastAPI + React + PostgreSQL)

```bash
cp .env.example .env   # set strong POSTGRES_PASSWORD and ENCRYPTION_KEY
docker compose up --build -d
```

### Deploy on Render + Neon (free)

The repo includes a `render.yaml` Blueprint for a single free Docker web service; PostgreSQL is hosted on Neon.

1. Create a free [Neon](https://neon.tech) project and copy its PostgreSQL connection string (keep it private — never commit it or paste it in chat/issues).
2. In [Render](https://render.com): **New → Blueprint**, connect this GitHub repo, and apply. Render reads `render.yaml`, builds the Dockerfile, and generates `ENCRYPTION_KEY` automatically.
3. When prompted (or later under the service's **Environment** tab), set `DATABASE_URL` to the Neon connection string.
4. After the first deploy, check the assigned URL. If it is not `https://evalforge-ai-a0dx.onrender.com`, update `ALLOWED_ORIGINS` in the Environment tab to the exact URL (no trailing slash) and redeploy.
5. Verify `https://<your-url>/api/health` returns OK, then open the site, add a provider API key in Settings, and run a comparison.

Notes: the free Render instance sleeps when idle, so the first load can take about a minute. A restart/redeploy wipes saved API keys (they live in RAM only) — users re-enter them; workspaces and history persist in Neon. Keep exactly one instance.

Production checklist:

- **Secrets:** set a strong, unique `ENCRYPTION_KEY` (and `POSTGRES_PASSWORD`) in your host's secret store only — never commit them or use the `.env.example` placeholders. `ENCRYPTION_KEY` signs anonymous workspace cookies; if it is unset an ephemeral secret is used and every restart orphans existing workspaces (the app logs a startup warning). Optionally set a dedicated `SESSION_SECRET` for cookie signing.
- **Database:** use real PostgreSQL via `DATABASE_URL` (e.g. Neon, or the Compose `postgres` service with its persistent volume). SQLite fallback is for local development only. Alembic owns the PostgreSQL schema (`alembic upgrade head` runs on container start; the app does not `create_all` against PostgreSQL, and `/api/health` fails if tables are missing). Back up the database and test a restore before relying on it.
- **Single instance only:** the API-key vault, rate limits, and model caches are in-process state, so run exactly **1 instance / 1 worker** (the Docker CMD pins `--workers 1`). A restart or redeploy wipes saved API keys — users simply re-enter them; workspaces/history in PostgreSQL survive. Move this state to Redis before scaling out.
- **Origin & HTTPS:** serve over HTTPS, prefer the single-container same-origin setup (FastAPI serving the React build), and set `ALLOWED_ORIGINS` to your exact production origin (no trailing slash).
- **Behind a proxy:** if your host terminates TLS and sets `X-Forwarded-For/Proto/Host` (e.g. Render), set `TRUST_PROXY_HEADERS=true` so rate limiting, the cookie `Secure` flag, and CSRF origin checks use the real client values. Never enable it when the app is directly exposed — those headers would be attacker-controlled.
- **Port:** the app, Compose port mapping, and healthchecks all follow `$PORT` (default `3000`), so hosts that inject a port work as-is.
- Inactive anonymous workspaces are pruned after `SESSION_RETENTION_DAYS` (default: `30`), checked hourly. Users can delete their workspace immediately from Settings.
- Includes `/api/health` healthcheck, security headers (CSP, frame denial, nosniff), CORS (`ALLOWED_ORIGINS`), origin validation, request body-size limits, and sliding-window rate limiting.

### Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port (app, Compose mapping, and healthchecks follow it) |
| `DATABASE_URL` | `sqlite:///./data/evalforge.db` | SQLAlchemy database URL (PostgreSQL in production, SQLite local only) |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated CORS/CSRF trusted origins (exact production origin, no trailing slash) |
| `SESSION_RETENTION_DAYS` | `30` | Workspace cookie lifetime and days before inactive workspaces are cleaned up |
| `ENCRYPTION_KEY` | *(ephemeral per boot)* | **Required in production.** Strong secret in host secrets; signs workspace cookies and derives the in-memory key-vault key |
| `SESSION_SECRET` | *(falls back to `ENCRYPTION_KEY`)* | Optional dedicated workspace-cookie signing secret |
| `TRUST_PROXY_HEADERS` | `false` | Set `true` only behind a trusted proxy (e.g. Render) that sets `X-Forwarded-*` |
| `VITE_API_BASE_URL` | *(empty — same origin)* | Optional FastAPI base URL when frontend is hosted separately |

## License

[MIT](LICENSE) © 2026 Maniraj Kyatham
