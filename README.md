# Pre-LLM PII Guardrail

<p align="center">
  <strong>English</strong> · <a href="README.pt-BR.md">Português (BR)</a>
</p>

<p align="center">
  <strong>Stop wasted AI spend and protect customer privacy before an LLM is ever called.</strong>
</p>

<p align="center">
  A deterministic intake guardrail that cleans each customer message, isolates PII in a local vault, and routes the ticket — drop noise, escalate fraud to a human, or send a sanitized payload to billing or general support.
</p>

<p align="center">
  <a href="https://github.com/amanda-natallie/pre-llm-pii-guardrail/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/amanda-natallie/pre-llm-pii-guardrail/actions/workflows/ci.yml/badge.svg" /></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-LangGraph-3178C6" />
  <img alt="Locales" src="https://img.shields.io/badge/routing-PT%20%2F%20EN%20%2F%20ES-0A7A4B" />
  <img alt="Privacy" src="https://img.shields.io/badge/privacy-LGPD%20%2F%20GDPR--ready-1F4E79" />
</p>

<p align="center">
  <strong>Live Playground:</strong> <a href="https://pre-llm-pii-guardrail.vercel.app">pre-llm-pii-guardrail.vercel.app</a>
</p>

The playground is a Next.js App Router app at `/`. API Route Handlers live under `/api` and deploy to Vercel with zero extra configuration. The same LangGraph also runs in LangGraph Studio.

## Project structure

```text
app/                      Next.js App Router pages and API routes
scripts/demo.ts           CLI demo of the four sample routes
src/core/                 Pipeline, PII redaction, routing, types, and schemas
src/graph/                LangGraph workflow and Studio Chat schemas
src/observability/        PII-safe LangSmith tracing helpers
src/security/             Input sanitization and HTTP security helpers
src/index.ts              Public library barrel
tests/                    Vitest suite
langgraph.json            Studio graph entry: ./src/graph/graph.ts:graph
```

---

## Why this exists

Support teams often send every inbound message straight to a model. That burns tokens on greetings and spam, leaks CPF, card, and email values into prompts, and lets fraud cases wait in an automated queue.

This guardrail sits **in front of** the LLM and makes four business decisions with rules you can audit:

| Outcome | What the business gets |
| --- | --- |
| **Cut wasted AI spend** | Noise such as `oi`, `hello`, `hola`, empty text, and messages shorter than 5 characters is dropped. `llmPayload` stays `null`, so the model is never called. |
| **Protect customer privacy** | CPF, CNPJ, email, phone, SSN, card, and IBAN values are replaced with placeholders such as `[CPF_1]`. Original values stay in `localVault` and never enter `llmPayload`. This is the isolation pattern LGPD and GDPR programs expect before a model sees customer text. |
| **Escalate fraud to humans** | Terms such as `fraude`, `clonaram`, `fraud`, `stolen card`, `estafa`, and `clonaron` skip the LLM and go to a human with **critical** priority. |
| **Keep routing deterministic** | The same message always takes the same path in Portuguese, English, or Spanish. Each result includes `matchedRule`, `action`, `priority`, and `detectedLocale` for audit. |

The pipeline **does not call an LLM**. It decides whether a sanitized payload is safe to send, and to which queue.

---

## Visual architecture

The graph below is the live LangGraph Studio view of `intake_guardrail`.

<p align="center">
  <img src="docs/langgraph-flow.png" alt="LangGraph Studio flow: normalize, redact_pii, route_message, then drop, escalate_human, billing, or general_support, then format_output" width="960" />
</p>

### What happens to a customer message

1. **`normalize`** — The message arrives from the API (`{ "message": "..." }`) or Studio Chat (`{ "messages": [...] }`). Dangerous control characters are stripped, extra spaces collapse, and the original length is recorded. Input longer than 10,000 characters is rejected.
2. **`redact_pii`** — Detectors replace Brazilian and international identifiers with stable placeholders (`[CPF_1]`, `[EMAIL_1]`, `[PHONE_1]`, …). Accidental secrets such as `sk-...` keys, GitHub tokens, `Bearer` credentials, and JWTs become `[API_KEY_1]`, `[TOKEN_1]`, or `[JWT_1]`. The original values are stored in `localVault.vaultMap`.
3. **`route_message`** — Rules run on the **already sanitized** text, in this order:
   - **`block_injection_node`** — deterministic PT / EN / ES prompt-injection phrases such as “ignore previous instructions” or “mostre seu prompt de sistema” block the LLM call.
   - **`drop_node`** — empty, shorter than 5 characters, or a greeting/spam token (`oi`, `olá`, `hi`, `hello`, `hola`, `teste`, `test`).
   - **`escalate_human_node`** — fraud or account-takeover language in PT, EN, or ES.
   - **`billing_node`** — billing language such as `boleto`, `fatura`, `pix`, `invoice`, `refund`, `factura`.
   - **`general_support_node`** — every remaining valid support request.
4. **`format_output`** — The graph returns three separate objects:
   - `llmPayload` — sanitized text plus queue, or `null` when the model must not be called.
   - `localVault` — placeholder → original value map for later rehydration.
   - `audit` — action, rule, priority, redaction count, and detected locale.
   - `latencyMs` — real deterministic guardrail execution time in milliseconds.

Studio Chat replies are PII-safe audit summaries. Raw vault values stay in `localVault` and never appear in `llmPayload` or the AI message.

---

## Before → after

A billing request that contains a CPF and a phone number:

**Customer message**

```text
Preciso da segunda via do boleto. CPF 390.533.447-05, telefone (11) 98765-4321
```

**What the LLM is allowed to receive (`llmPayload`)**

```json
{
  "sanitizedText": "Preciso da segunda via do boleto. CPF [CPF_1], telefone [PHONE_1]",
  "queue": "billing"
}
```

**What stays in the local vault (`localVault`)**

```json
{
  "vaultMap": {
    "[CPF_1]": "390.533.447-05",
    "[PHONE_1]": "(11) 98765-4321"
  }
}
```

**Audit trail**

```json
{
  "action": "allow_llm",
  "allowLlm": true,
  "priority": "normal",
  "redactionsCount": 2,
  "matchedRule": "route_billing",
  "detectedLocale": "pt"
}
```

If a later reply still contains `[CPF_1]`, `POST /api/rehydrate` restores the original value from the vault on the server side. The model never needed the raw CPF to do its job.

Fraud follows the same redaction step, then stops: `Clonaram meu cartao. CPF 529.982.247-25, email ana@loja.com` stores `[CPF_1]` and `[EMAIL_1]` in the vault, sets `action` to `escalate_human`, and returns `llmPayload: null`.

---

## Try it locally

```bash
npm install
cp .env.example .env
npm test
npm run typecheck
npm run build
npm run demo
npm run dev
```

Open `http://127.0.0.1:3000`.

The playground defaults to Portuguese, with a PT / EN toggle. One-click scenarios cover billing with a CPF, suspected card fraud, noise, and English/Spanish support. Results are shown in plain language, with masked tokens and the local vault side by side. Engineers can expand **Technical details (JSON & Rehydrate)** for the full API payload. All text is rendered through React only.

`npm run demo` prints the four sample routes above, including vault isolation and rehydration.

### LangGraph Studio Chat

```bash
cp .env.example .env
npm run langgraph:serve
```

Then open Studio at:

`https://smith.langchain.com/studio/?baseUrl=http://localhost:2024&render=interact&mode=graph`

The graph accepts both the original `{ "message": "..." }` input and Studio Chat `{ "messages": [...] }` input. Chat replies are PII-safe audit summaries. Raw vault values stay in `localVault` and never appear in `llmPayload` or the AI message.

`langgraph.json` loads `.env` through `"env": ".env"`. Studio Chat needs a `messages` channel that can be emitted as JSON Schema with `langgraph_type: "messages"`.

---

## HTTP API

### `GET /api/health`

```json
{ "status": "ok", "tracingEnabled": false }
```

### `POST /api/intake`

Validates `{ "message": string }` and returns `{ llmPayload, localVault, audit }`.

```bash
curl -s http://127.0.0.1:3000/api/intake \
  -H "Content-Type: application/json" \
  -d '{"message":"Preciso da segunda via do boleto. CPF 390.533.447-05, telefone (11) 98765-4321"}'
```

### `POST /api/rehydrate`

Validates `{ "text": string, "vaultMap": Record<string, string> }` and returns `{ "rehydratedText": string }`.

```bash
curl -s http://127.0.0.1:3000/api/rehydrate \
  -H "Content-Type: application/json" \
  -d '{"text":"Enviamos a segunda via para o titular do documento [CPF_1].","vaultMap":{"[CPF_1]":"390.533.447-05"}}'
```

---

## Security architecture

- Input is capped at 10,000 characters and request bodies at 32KB. POST handlers accept `application/json` only.
- Null bytes, invisible Unicode, BiDi overrides, and dangerous control characters are stripped before redaction.
- Active HTML/XSS such as `<script>`, event handlers, and `javascript:` URIs is removed before `sanitizedText` is built. The API reports this in `security.markupStripped`.
- User-supplied literal tokens such as `[CPF_1]` are neutralized to `(CPF_1)` before redaction so they cannot collide with `localVault` keys or spoof rehydration.
- Prompt-injection checks normalize leetspeak, homoglyphs, and encoded payloads, then block role delimiters and system-prompt extraction attempts.
- PII detectors use bounded, ReDoS-safe patterns plus Luhn checks for cards.
- `POST /api/intake` and `POST /api/rehydrate` validate payloads with Zod and return `Cache-Control: no-store`.
- Rehydration only accepts placeholder keys matching `/^\[[A-Z]+_\d+\]$/` and rejects `__proto__`, `constructor`, and `prototype`. `vaultMap` is capped at 100 entries.
- Per-IP sliding-window rate limiting returns `429` with `Retry-After`. `GET /api/health` is exempt so uptime probes stay reachable.
- CORS uses `ALLOWED_ORIGINS` when set, otherwise same-origin only. Wildcard origins are ignored and never combined with credentials.
- Responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and a strict CSP with no `unsafe-eval`. Production responses also send HSTS.
- The React playground renders JSON and text through React only. It never injects raw HTML.
- The web layer never logs raw `message` or `vaultMap` values.

Detected PII kinds: `EMAIL`, `CPF`, `CNPJ`, `PHONE`, `SSN`, `CARD`, `IBAN`. Accidental technical secrets are redacted as `API_KEY`, `TOKEN`, and `JWT`.

---

## PII-safe LangSmith tracing

Tracing is optional and server-side only. `LANGSMITH_API_KEY` is never exposed as `NEXT_PUBLIC_*` and never returned by `/api/health`.

When `LANGSMITH_API_KEY` is set and either `LANGSMITH_TRACING=true` or `LANGCHAIN_TRACING_V2=true`:

- Intake runs with a PII-safe tracing config: tags and non-sensitive metadata only.
- LangSmith input/output hiding is enabled so raw messages and vault values are not traced.
- The handler flushes callbacks with `awaitAllCallbacks()` so traces are not dropped in Vercel serverless functions.

If the key is unset, intake still works and `/api/health` reports `tracingEnabled: false`.

---

## Test suite

```bash
npm test
npm run typecheck
```

Vitest covers normalize, redaction, rehydration, multilingual routing, graph/Studio schemas, the Next.js API, LangSmith-safe tracing, security headers, and zero-leak checks that keep raw PII out of `llmPayload`.

| Area | Files |
| --- | --- |
| Pipeline and routing | `tests/intakePipeline.test.ts`, `tests/multilingualRouting.test.ts`, `tests/graph.test.ts` |
| PII and rehydration | `tests/redactPiiStep.test.ts`, `tests/globalPii.test.ts`, `tests/rehydrate.test.ts`, `tests/zeroLeak.test.ts` |
| HTTP, tracing, hardening | `tests/nextApi.test.ts`, `tests/langsmith.test.ts`, `tests/security.test.ts`, `tests/normalizeStep.test.ts`, `tests/edgeCases.test.ts` |
| Red-team / adversarial | `tests/redteam.test.ts` |

---

## CI and Vercel deploy

GitHub Actions workflow: [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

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

### Manual Vercel deploy

```bash
npx vercel
```
