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

## Security architecture

- Input is capped at 10,000 characters and request bodies at 32KB.
- Null bytes and dangerous control characters are stripped before redaction.
- PII detectors use bounded, ReDoS-safe patterns plus Luhn checks for cards.
- `POST /api/intake` and `POST /api/rehydrate` validate payloads with Zod and return `Cache-Control: no-store`.
- Rehydration only accepts placeholder keys matching `/^\[[A-Z]+_\d+\]$/` and rejects `__proto__`, `constructor`, and `prototype`.
- Per-IP sliding-window rate limiting returns `429` with `Retry-After`.
- CORS uses `ALLOWED_ORIGINS` when set, otherwise same-origin only. Wildcard origins are never combined with credentials.
- Responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and a strict CSP with no `unsafe-eval`.
- The React playground renders JSON and text through React only. It never injects raw HTML.
- The web layer never logs raw `message` or `vaultMap` values.

## PII-safe LangSmith tracing

Tracing is optional and server-side only. `LANGSMITH_API_KEY` is never exposed as `NEXT_PUBLIC_*` and never returned by `/api/health`.

When `LANGSMITH_API_KEY` and `LANGSMITH_TRACING=true` are set:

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

## Vercel

This repo is ready for Vercel Next.js deployment:

```bash
npx vercel
```

Set these environment variables in the Vercel project:

- `LANGSMITH_API_KEY`
- `LANGSMITH_TRACING`
- `LANGSMITH_PROJECT`
- `LANGSMITH_ENDPOINT`
- `ALLOWED_ORIGINS`
