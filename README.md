# Pre-LLM PII Guardrail

Deterministic intake pipeline that normalizes customer messages, redacts Brazilian and international PII into a server-only vault, and decides whether a sanitized payload may reach an LLM.

The playground is a Next.js App Router app at `/`. API Route Handlers live under `/api` and deploy to Vercel with zero extra configuration.

## Local development

```bash
npm install
cp .env.example .env
npm test
npm run typecheck
npm run build
npm run dev
```

Open `http://127.0.0.1:3000`.

## LangGraph Studio Chat

```bash
cp .env.example .env
npm run langgraph:serve
```

Then open Studio at:

`https://smith.langchain.com/studio/?baseUrl=http://localhost:2024&render=interact&mode=graph`

The graph accepts both the original `{ "message": "..." }` input and Studio Chat `{ "messages": [...] }` input. Chat replies are PII-safe audit summaries. Raw vault values stay in `localVault` and never appear in `llmPayload` or the AI message.

`langgraph.json` loads `.env` through `"env": ".env"`. Studio Chat needs a `messages` channel that can be emitted as JSON Schema with `langgraph_type: "messages"`.

## Security architecture

- Input is capped at 10,000 characters and request bodies at 32KB.
- Null bytes and dangerous control characters are stripped before redaction.
- PII detectors use bounded, ReDoS-safe patterns plus Luhn checks for cards.
- `POST /api/intake` and `POST /api/rehydrate` validate payloads with Zod and return `Cache-Control: no-store`.
- Rehydration only accepts placeholder keys matching `/^\[[A-Z]+_\d+\]$/` and rejects `__proto__`, `constructor`, and `prototype`.
- Per-IP sliding-window rate limiting returns `429` with `Retry-After`. `GET /api/health` is exempt so uptime probes stay reachable.
- CORS uses `ALLOWED_ORIGINS` when set, otherwise same-origin only. Wildcard origins are ignored and never combined with credentials.
- Responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and a strict CSP with no `unsafe-eval`. Production responses also send HSTS.
- The React playground renders JSON and text through React only. It never injects raw HTML.
- The web layer never logs raw `message` or `vaultMap` values.

## PII-safe LangSmith tracing

Tracing is optional and server-side only. `LANGSMITH_API_KEY` is never exposed as `NEXT_PUBLIC_*` and never returned by `/api/health`.

When `LANGSMITH_API_KEY` is set and either `LANGSMITH_TRACING=true` or `LANGCHAIN_TRACING_V2=true`:

- Intake runs with a PII-safe tracing config: tags and non-sensitive metadata only.
- LangSmith input/output hiding is enabled so raw messages and vault values are not traced.
- The handler flushes callbacks with `awaitAllCallbacks()` so traces are not dropped in Vercel serverless functions.

If the key is unset, intake still works and `/api/health` reports `tracingEnabled: false`.

## API

### `GET /api/health`

```json
{ "status": "ok", "tracingEnabled": false }
```

### `POST /api/intake`

Validates `{ "message": string }` and returns `{ llmPayload, localVault, audit }`.

### `POST /api/rehydrate`

Validates `{ "text": string, "vaultMap": Record<string, string> }` and returns `{ "rehydratedText": string }`.

## CI and Vercel deploy

GitHub Actions workflow: `.github/workflows/ci.yml`.

On every pull request and on pushes to `main` or `master` (this repository's default branch is `master`):

1. `npm ci`
2. `npm run typecheck`
3. `npm test`
4. `npm run build`

After CI passes, a push to `main` or `master` deploys to Vercel production. If the Vercel GitHub Secrets below are not set yet, the deploy job skips successfully and prints a notice. `.env` and secret values are never committed.

### GitHub Actions secrets

Set these in the GitHub repository under **Settings → Secrets and variables → Actions**:

| Secret | Purpose |
| --- | --- |
| `VERCEL_TOKEN` | Vercel personal or team token used by the deploy job |
| `VERCEL_ORG_ID` | Vercel team or user ID (`orgId` from `.vercel/project.json` after `vercel link`) |
| `VERCEL_PROJECT_ID` | Vercel project ID (`projectId` from `.vercel/project.json`) |

### Vercel environment variables

Set these in the Vercel project under **Settings → Environment Variables**. They are runtime config for the Next.js app, not GitHub Secrets:

| Variable | Example | Purpose |
| --- | --- | --- |
| `LANGSMITH_API_KEY` | `lsv2_...` | Server-side LangSmith key. Leave unset to disable tracing. |
| `LANGSMITH_TRACING` | `true` | Enables PII-safe tracing when the API key is present. |
| `LANGSMITH_PROJECT` | `pre-llm-pii-guardrail` | LangSmith project name. |
| `ALLOWED_ORIGINS` | `https://your-app.vercel.app` | Comma-separated browser origins allowed to call the API. Use explicit origins only. |

Optional:

- `LANGSMITH_ENDPOINT` — defaults to `https://api.smith.langchain.com`
- `LANGCHAIN_TRACING_V2` — accepted as an alternate tracing flag

## Manual Vercel deploy

```bash
npx vercel
```
