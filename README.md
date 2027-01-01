<div align="center">

<img src="public/logo.png" alt="EvalForge AI logo" width="96" height="96" />

# EvalForge AI

### Four AI models. One prompt. One winner.

A multi-model LLM evaluation workbench — send one prompt to **Gemini, GPT, Claude and Groq** side by side, and compare every answer by quality score, latency and cost. No sign-up: bring your own API key and start evaluating.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-eval--forge--ai--seven.vercel.app-2563eb?style=for-the-badge)](https://eval-forge-ai-seven.vercel.app/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](LICENSE)

![React](https://img.shields.io/badge/React-TypeScript-61dafb?logo=react&logoColor=black)
![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169e1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-single%20container-2496ed?logo=docker&logoColor=white)

**[Live Demo](https://eval-forge-ai-seven.vercel.app/)** · **[GitHub](https://github.com/maniraj48/EvalForge-AI)** · **[Author](https://maniraj-kyatham-portfolio.vercel.app/)**

> The frontend loads instantly from Vercel. The backend runs on a free instance that sleeps when idle, so the first data load can take a little while (the UI shows a "Waking up the server…" banner). After that it responds normally.

</div>

---

## Overview

Choosing an LLM usually means juggling four provider tabs and guessing which answer was actually better. EvalForge AI puts the comparison in one place: one prompt, every model in parallel, with deterministic scoring, latency and estimated cost for each response — plus batch suites, document-grounded evaluation, prompt experiments and a leaderboard built from your own runs.

It is built for testing and experimenting, so there is deliberately **no login or sign-up**. You paste your own provider API key (BYOK); keys are encrypted and held only in server memory for a short session, never stored on disk.

## Screenshots

> Screenshots show the real UI seeded with demo data, so scores, latency and cost values are illustrative.

### Overview dashboard

KPI summary, model quality comparison, daily quality trend, recent runs and provider readiness at a glance.

![Overview dashboard](docs/screenshots/overview.png)

### Run details — response cards with scores

Every response is scored and shown with latency, token usage and estimated cost.

![Run details with model response cards](docs/screenshots/live-comparison.png)

### Model leaderboard

Rankings and a quality-vs-latency chart aggregated from your recorded runs.

![Model leaderboard](docs/screenshots/leaderboard.png)

### AI providers — bring your own key

Connect Gemini, OpenAI, Anthropic Claude or Groq with your own API key. Keys stay in server memory only.

![AI providers page](docs/screenshots/providers.png)

### Batch test suites

Benchmark up to 15 prompts across models from line, pipe-delimited, CSV or JSON input.

![Batch test suites](docs/screenshots/batch-suite.png)

### Document evaluation

Upload a document and score how faithfully each model answers from its contents.

![Document evaluation](docs/screenshots/document-evaluation.png)

## Features

- **Live comparison** — Parallel multi-model evaluation across Google Gemini, OpenAI, Anthropic Claude and Groq, with Markdown/table rendering, token presets (1024 / 2048 / 4096), optional reference-answer checks, and Copy/Raw controls.
- **Overview dashboard** — KPI summary, model comparison bar chart, daily quality trends, recent runs and provider readiness toggles.
- **Batch test suites** — Benchmark up to 15 prompts × 4 models via line, pipe-delimited, CSV or JSON input, with aggregate summaries and CSV export.
- **Document RAG evaluation** — Upload PDF, DOCX, TXT or Markdown files (up to 10 MB, 20 documents per session); text is extracted, chunked and retrieved as top-K supporting passages, and answer faithfulness is scored deterministically. Indexing is capped at the first 60 chunks; longer documents show an indexed-vs-total warning in the UI.
- **Model leaderboard** — Sortable rankings plus a Quality vs. Latency scatter chart, aggregated from your workspace's recorded runs.
- **Prompt experiments** — Versioned system instructions (V1, V2, V3…) tested side by side across models.
- **Template library** — Reusable prompt templates from every page via the top bar and `⌘K` palette, with search, categories, CRUD, duplicate and reset-to-defaults.
- **History & exports** — Search and filter runs by type (live, batch, document, experiment), inspect, re-run, add human review, export CSV/PDF, or back up and restore the whole workspace as JSON. History is paginated (`limit`/`offset` with `total`/`hasMore`).
- **Anonymous, no sign-up** — Your workspace lives in your browser via a signed `HttpOnly` cookie, kept for `SESSION_RETENTION_DAYS` (default 30) and refreshed on use. Clearing cookies loses it, so export a JSON backup to keep your data. You can delete the workspace immediately from Settings.
- **Strict BYOK key sessions** — API keys are encrypted in server RAM (AES-256-GCM), never persisted to disk, never returned in full, and auto-expire after your chosen 15 min / 30 min / 1 hr / 2 hr window. This key TTL is separate from the longer workspace lifetime.

## How It Works

1. **Add your API key** — Open **AI providers**, paste a Gemini, OpenAI, Anthropic or Groq key, and test the connection. No account needed; the key stays in server memory for your chosen session window.
2. **Pick models and send one prompt** — In **Live comparison**, select the models and run. All providers are called in parallel.
3. **Compare and score** — Each answer gets a deterministic quality score with latency, token usage and estimated cost, so the winner is clear.
4. **Go deeper** — Run batch suites, evaluate answers against your documents, test prompt versions, and track everything on the leaderboard and in history.

## Scoring Methodology

Scoring is **deterministic and heuristic** — relevance, completeness, reference-answer overlap, document faithfulness and hallucination-risk checks computed locally, with **no hidden AI judge calls** and no extra cost.

Honest limitation: these are lexical scores. Without a reference answer, the overall score mainly reflects relevance and completeness, not factual correctness. The UI labels "Leader" badges and leaderboard rankings accordingly, and human review is available on every response for a quality verdict. Latency is measured per provider call; cost is estimated from published per-model pricing, and unknown/unpriced models report no cost rather than an invented number.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | FastAPI (Python), SQLAlchemy, Alembic migrations |
| Database | PostgreSQL in production (Neon), SQLite for local development |
| Providers | Google Gemini, OpenAI, Anthropic Claude, Groq (BYOK) |
| Deployment | Frontend on Vercel, backend Docker container on Render (Singapore), Neon PostgreSQL |
| Testing | pytest (backend, mocked providers), TypeScript check + Vite build |

## Architecture

```text
Browser (React + TypeScript SPA)
        │  same-origin /api requests, signed workspace cookie
        ▼
FastAPI backend (single container, 1 worker)
        ├── Provider adapters ──► Gemini / OpenAI / Anthropic / Groq
        ├── Deterministic scoring engine (relevance, completeness,
        │   reference overlap, faithfulness, latency, cost)
        ├── Document pipeline (extract → chunk → retrieve top-K)
        ├── In-memory key vault (AES-256-GCM, short TTL, RAM only)
        └── SQLAlchemy + Alembic ──► PostgreSQL (Neon)
```

The backend serves the compiled React build, so production is one same-origin container. In-process state (key vault, rate limits, model caches) is why it runs as exactly one instance/worker; a restart wipes saved API keys while workspaces and history persist in PostgreSQL.

## Getting Started

Requires **Python 3.11+** and **Node.js 22 LTS**. No server-side API keys are required — connect your own provider keys in the **AI providers** page after launching.

### Option 1 — Backend + frontend dev servers

```bash
# Terminal 1: FastAPI backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

```bash
# Terminal 2: React frontend (Vite proxies /api to FastAPI)
npm ci
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

> If your local SQLite database predates a migration (for example `no such column: documents.total_chunk_count`), run `python -m alembic upgrade head` once and restart the backend.

### Option 2 — Single-server production mode

FastAPI serving the compiled React `dist/`:

```bash
npm ci && npm run build
uvicorn backend.main:app --host 0.0.0.0 --port 3000
```

Open `http://localhost:3000`.

### Option 3 — Docker Compose (app + PostgreSQL)

```bash
cp .env.example .env   # set strong POSTGRES_PASSWORD and ENCRYPTION_KEY
docker compose up --build -d
```

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port (app, Compose mapping and healthchecks follow it) |
| `DATABASE_URL` | SQLite file (local dev) | PostgreSQL connection string in production (e.g. Neon); keep it private, never commit it |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated CORS/CSRF trusted origins — exact production origin, **no trailing slash** |
| `SESSION_RETENTION_DAYS` | `30` | Workspace cookie lifetime and days before inactive workspaces are cleaned up |
| `ENCRYPTION_KEY` | *(ephemeral per boot)* | **Required in production.** Strong secret in host secrets; signs workspace cookies and derives the in-memory key-vault key. Changing it orphans existing workspaces |
| `SESSION_SECRET` | *(falls back to `ENCRYPTION_KEY`)* | Optional dedicated workspace-cookie signing secret |
| `TRUST_PROXY_HEADERS` | `false` | Set `true` only behind a trusted proxy (e.g. Render) that sets `X-Forwarded-*` |
| `VITE_API_BASE_URL` | *(empty — same origin)* | Optional FastAPI base URL when the frontend is hosted separately |

## Deployment

The live demo is split for fast first loads: the **frontend runs on Vercel** (instant CDN delivery) and the **backend runs as a Docker web service on Render (Singapore)** with **Neon PostgreSQL** in the same region. The backend URL (`https://evalforge-ai-a0dx.onrender.com`) is the API only after the split; the public site is https://eval-forge-ai-seven.vercel.app/. The backend still serves the compiled frontend as a fallback, so the single-container setup below also works on its own.

### Frontend (Vercel)

1. In [Vercel](https://vercel.com): **Add New → Project**, import this GitHub repo. Framework preset **Vite**, build command `npm run build`, output directory `dist` (also declared in `vercel.json`, which adds SPA rewrites and asset caching).
2. Add environment variable `VITE_API_BASE_URL=https://evalforge-ai-a0dx.onrender.com` (**no trailing slash**) for Production and Preview, then deploy.
3. Copy the assigned Vercel URL (the live demo uses `https://eval-forge-ai-seven.vercel.app`) — the backend needs it next.

### Backend (Render + Neon)

1. Create a free [Neon](https://neon.tech) project and copy its PostgreSQL connection string (keep it private — never commit it or paste it in chat/issues).
2. In [Render](https://render.com): **New → Blueprint**, connect this GitHub repo, and apply. Render reads `render.yaml`, builds the Dockerfile, and generates `ENCRYPTION_KEY` automatically.
3. When prompted (or later under the service's **Environment** tab), set `DATABASE_URL` to the Neon connection string and `TRUST_PROXY_HEADERS=true`.
4. Set `ALLOWED_ORIGINS` in the Environment tab to the exact Vercel frontend URL from above (`https://eval-forge-ai-seven.vercel.app` for the live demo, **no trailing slash**) and redeploy. A trailing slash or wrong origin breaks CORS and the workspace cookie.
5. Verify `https://evalforge-ai-a0dx.onrender.com/api/health` returns OK, then open the Vercel site, add a provider API key, and run a comparison.

Keep the backend and database in the **same region** — a cross-region setup makes every query slow. The frontend loads instantly from Vercel; the free Render backend sleeps when idle, so the first API response can take up to about a minute (the UI shows a "Waking up the server…" banner and pings `/api/health` on load). A restart/redeploy wipes saved API keys (they live in RAM only); users re-enter them, while workspaces and history persist in Neon. Keep exactly **one backend instance**.

### Production checklist

- **Secrets:** set a strong, unique `ENCRYPTION_KEY` (and `POSTGRES_PASSWORD`) in your host's secret store only — never commit them or use the `.env.example` placeholders. If `ENCRYPTION_KEY` is unset an ephemeral secret is used and every restart orphans existing workspaces (the app logs a startup warning). Optionally set a dedicated `SESSION_SECRET`.
- **Database:** use real PostgreSQL via `DATABASE_URL`. SQLite fallback is for local development only. Alembic owns the PostgreSQL schema (`alembic upgrade head` runs on container start; the app does not `create_all` against PostgreSQL, and `/api/health` fails if tables are missing). Back up the database and test a restore before relying on it.
- **Single instance only:** the API-key vault, rate limits and model caches are in-process state, so run exactly **1 instance / 1 worker** (the Docker CMD pins `--workers 1`). Move this state to Redis before scaling out.
- **Origin & HTTPS:** serve over HTTPS. With the Vercel/Render split, set `ALLOWED_ORIGINS` on Render to the exact Vercel origin (no trailing slash) and `VITE_API_BASE_URL` on Vercel to the exact Render backend URL (no trailing slash); the workspace cookie uses `SameSite=None; Secure; Partitioned` on HTTPS for cross-site use.
- **Behind a proxy:** if your host terminates TLS and sets `X-Forwarded-For/Proto/Host` (e.g. Render), set `TRUST_PROXY_HEADERS=true` so rate limiting, the cookie `Secure` flag and CSRF origin checks use the real client values. Never enable it when the app is directly exposed — those headers would be attacker-controlled.
- **Port:** the app, Compose port mapping and healthchecks all follow `$PORT` (default `3000`).
- Inactive anonymous workspaces are pruned after `SESSION_RETENTION_DAYS` (default `30`), checked hourly. Users can delete their workspace immediately from Settings.
- Includes `/api/health` healthcheck, security headers (CSP, frame denial, nosniff), CORS (`ALLOWED_ORIGINS`), origin validation, request body-size limits and sliding-window rate limiting.

## Privacy & Security

- **No accounts:** anonymous workspaces identified by a signed `HttpOnly` cookie; no email, no password, nothing to leak.
- **BYOK keys:** encrypted with AES-256-GCM and held only in server RAM with a 15 min – 2 hr TTL you choose; never written to disk or returned in full. A server restart wipes them.
- **Your data:** prompts, documents and responses are stored in the server database under your workspace until retention ends (default 30 days inactive) or you delete the workspace in Settings. JSON export/import gives you a portable backup.
- **Hardening:** CSP and frame-denial headers, CSRF origin checks, request body-size limits, document parser caps, per-IP workspace creation limits and rate limiting. Document content is treated as untrusted input in evaluation prompts.

## API Overview

The frontend talks to a same-origin JSON API under `/api`. Main groups:

| Area | Endpoints |
| --- | --- |
| Health & session | `GET /api/health`, `GET /api/session`, `PUT /api/session/ttl`, `DELETE /api/session/keys`, `DELETE /api/workspace` |
| Providers | `GET /api/providers`, `POST/DELETE /api/providers/{id}/credential`, `POST /api/providers/{id}/toggle`, `POST /api/providers/{id}/test` |
| Evaluation | `GET /api/overview`, `POST /api/compare`, `POST /api/batch/run`, `POST /api/experiments/run`, `GET /api/leaderboard` |
| Documents | `GET /api/documents`, `POST /api/documents/upload`, `POST /api/documents/{id}/evaluate`, `DELETE /api/documents/{id}` |
| History & review | `GET /api/history` (paginated), `GET/DELETE /api/history/{run_id}`, `POST /api/history/{run_id}/responses/{response_id}/review` |
| Workspace data | `GET/PUT /api/settings`, templates CRUD under `/api/templates`, prompt versions under `/api/prompt-versions`, `GET /api/session/export`, `POST /api/session/import` |

## Testing

```bash
# Backend tests (mocked providers, no real API keys needed)
pip install -r backend/requirements-dev.txt
pytest -v

# Frontend type check and production build
npm ci
npm run lint
npm run build
```

## Project Structure

```text
EvalForge-AI/
├── backend/            # FastAPI app: providers, scoring, documents, store
├── src/                # React + TypeScript frontend (12 pages)
│   ├── pages/          # Overview, Compare, Batch, Documents, Leaderboard, …
│   ├── components/     # Shared UI components
│   └── services/       # API client
├── alembic/            # Database migrations
├── tests/              # Backend API tests (pytest)
├── docs/screenshots/   # README screenshots (demo data)
├── public/             # Logo, favicon
├── Dockerfile          # Single-container production image
├── docker-compose.yml  # App + PostgreSQL for local production mode
└── render.yaml         # Render Blueprint (Singapore)
```

## Limitations & Roadmap

- Scores are heuristic/lexical, not an AI judge — treat rankings as a comparison aid and use human review for verdicts.
- Document indexing is capped at the first 60 chunks, with an explicit warning when a document is truncated.
- Single-instance by design (in-memory key vault); Redis-backed state is needed before scaling out.
- Free-tier hosting sleeps when idle, so the first request after a break is slow.
- Possible next steps: CAPTCHA only if abuse appears (still no accounts), more providers, and richer reference-answer evaluation.

## License

[MIT](LICENSE) © 2026 Maniraj Kyatham

## Author

**Maniraj Kyatham** — final-year B.Tech Information Technology student, ACE Engineering College, Hyderabad.

- Portfolio: https://maniraj-kyatham-portfolio.vercel.app/
- GitHub: https://github.com/maniraj48
- LinkedIn: https://linkedin.com/in/maniraj-kyatham

<div align="center">

**[Try EvalForge AI](https://eval-forge-ai-seven.vercel.app/)** — four AI models, one prompt, one winner.

</div>
