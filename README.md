# Pre-LLM PII Guardrail

Deterministic intake pipeline that normalizes customer messages, redacts Brazilian PII into a server-only vault, and decides whether a sanitized payload may reach an LLM.

The playground is served at `/`. The same handlers deploy as Vercel Functions under `/api`.

## Local development

```bash
npm install
npm test
npm run build
npm run dev
```

Open `http://127.0.0.1:3000`.

## API

### `GET /api/health`

```bash
curl http://127.0.0.1:3000/api/health
```

```json
{ "status": "ok" }
```

### `POST /api/intake`

Validates `{ "message": string }`, runs `intakePipeline`, and returns `{ llmPayload, localVault, audit }`.

```bash
curl -X POST http://127.0.0.1:3000/api/intake \
  -H "Content-Type: application/json" \
  -d '{"message":"Preciso da segunda via do boleto. CPF 390.533.447-05"}'
```

Missing or non-string `message` returns `400` with `{ "error": "message must be a string" }`.

### `POST /api/rehydrate`

Validates `{ "text": string, "vaultMap": Record<string, string> }` and returns `{ "rehydratedText": string }`.

```bash
curl -X POST http://127.0.0.1:3000/api/rehydrate \
  -H "Content-Type: application/json" \
  -d '{"text":"We sent the invoice to [EMAIL_1]","vaultMap":{"[EMAIL_1]":"ana@loja.com"}}'
```

## Vercel

This repo is zero-config for Vercel:

- `public/` is served as the static playground
- `api/health.ts`, `api/intake.ts`, and `api/rehydrate.ts` become the HTTP endpoints

```bash
npx vercel
```
