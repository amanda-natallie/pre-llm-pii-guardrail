# Pre-LLM PII Guardrail

<p align="center">
  <a href="README.md">English</a> · <strong>Português (BR)</strong>
</p>

<p align="center">
  <strong>Corte gasto desnecessário com IA e proteja a privacidade do cliente antes de chamar um LLM.</strong>
</p>

<p align="center">
  Guardrail determinístico de entrada que limpa cada mensagem do cliente, isola PII em um cofre local e roteia o chamado — descarta ruído, escala fraude para um humano ou envia um payload sanitizado para cobrança ou suporte geral.
</p>

<p align="center">
  <a href="https://github.com/amanda-natallie/pre-llm-pii-guardrail/actions/workflows/ci.yml"><img alt="Status do CI" src="https://github.com/amanda-natallie/pre-llm-pii-guardrail/actions/workflows/ci.yml/badge.svg" /></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-LangGraph-3178C6" />
  <img alt="Idiomas" src="https://img.shields.io/badge/routing-PT%20%2F%20EN%20%2F%20ES-0A7A4B" />
  <img alt="Privacidade" src="https://img.shields.io/badge/privacy-LGPD%20%2F%20GDPR--ready-1F4E79" />
</p>

<p align="center">
  <strong>Playground ao vivo:</strong> <a href="https://pre-llm-pii-guardrail.vercel.app">pre-llm-pii-guardrail.vercel.app</a>
</p>

O playground é um app Next.js App Router em `/`. Os Route Handlers da API ficam em `/api` e fazem deploy na Vercel sem configuração extra. O mesmo LangGraph também roda no LangGraph Studio.

## Estrutura do projeto

```text
app/                      Páginas do Next.js App Router e rotas da API
scripts/demo.ts           Demo de CLI das quatro rotas de exemplo
src/core/                 Pipeline, redação de PII, roteamento, tipos e schemas
src/graph/                Workflow LangGraph e schemas do Studio Chat
src/observability/        Helpers de tracing LangSmith seguros para PII
src/security/             Sanitização de entrada e helpers de segurança HTTP
src/index.ts              Barrel público da biblioteca
tests/                    Suíte Vitest
langgraph.json            Entrada do grafo no Studio: ./src/graph/graph.ts:graph
```

---

## Por que isso existe

Times de atendimento costumam enviar toda mensagem recebida direto para um modelo. Isso gasta tokens com cumprimentos e spam, vaza CPF, cartão e e-mail nos prompts, e deixa casos de fraude esperando em uma fila automatizada.

Este guardrail fica **na frente** do LLM e toma quatro decisões de negócio com regras que dá para auditar:

| Resultado | O que o negócio ganha |
| --- | --- |
| **Reduz gasto desperdiçado com IA** | Ruído como `oi`, `hello`, `hola`, texto vazio e mensagens com menos de 5 caracteres é descartado. `llmPayload` permanece `null`, então o modelo nunca é chamado. |
| **Protege a privacidade do cliente** | CPF, CNPJ, e-mail, telefone, SSN, cartão e IBAN são substituídos por placeholders como `[CPF_1]`. Os valores originais ficam em `localVault` e nunca entram em `llmPayload`. Esse é o padrão de isolamento que programas de LGPD e GDPR esperam antes de um modelo ver o texto do cliente. |
| **Escala fraude para atendimento humano** | Termos como `fraude`, `clonaram`, `fraud`, `stolen card`, `estafa` e `clonaron` pulam o LLM e vão para um humano com prioridade **crítica**. |
| **Mantém o roteamento determinístico** | A mesma mensagem sempre segue o mesmo caminho em português, inglês ou espanhol. Cada resultado inclui `matchedRule`, `action`, `priority` e `detectedLocale` para auditoria. |

O pipeline **não chama um LLM**. Ele decide se um payload sanitizado pode ser enviado com segurança, e para qual fila.

---

## Arquitetura visual

O grafo abaixo é a visão ao vivo do LangGraph Studio de `intake_guardrail`.

<p align="center">
  <img src="docs/langgraph-flow.png" alt="Fluxo do LangGraph Studio: normalize, redact_pii, route_message, depois drop, escalate_human, billing ou general_support, e então format_output" width="960" />
</p>

### O que acontece com a mensagem do cliente

1. **`normalize`** — A mensagem chega pela API (`{ "message": "..." }`) ou pelo Studio Chat (`{ "messages": [...] }`). Caracteres de controle perigosos são removidos, espaços extras são unificados e o comprimento original é registrado. Entrada com mais de 10.000 caracteres é rejeitada.
2. **`redact_pii`** — Os detectores substituem identificadores brasileiros e internacionais por placeholders estáveis (`[CPF_1]`, `[EMAIL_1]`, `[PHONE_1]`, …). Segredos colados por acidente, como chaves `sk-...`, tokens do GitHub, credenciais `Bearer` e JWTs, viram `[API_KEY_1]`, `[TOKEN_1]` ou `[JWT_1]`. Os valores originais ficam em `localVault.vaultMap`.
3. **`route_message`** — As regras rodam sobre o texto **já sanitizado**, nesta ordem:
   - **`block_injection_node`** — frases determinísticas de prompt injection em PT / EN / ES, como “ignore previous instructions” ou “mostre seu prompt de sistema”, bloqueiam a chamada de IA.
   - **`drop_node`** — vazio, com menos de 5 caracteres, ou um cumprimento/spam (`oi`, `olá`, `hi`, `hello`, `hola`, `teste`, `test`).
   - **`escalate_human_node`** — linguagem de fraude ou tomada de conta em PT, EN ou ES.
   - **`billing_node`** — linguagem de cobrança como `boleto`, `fatura`, `pix`, `invoice`, `refund`, `factura`.
   - **`general_support_node`** — qualquer outro pedido de suporte válido.
4. **`format_output`** — O grafo devolve três objetos separados:
   - `llmPayload` — texto sanitizado mais a fila, ou `null` quando o modelo não deve ser chamado.
   - `localVault` — mapa placeholder → valor original para rehidratação posterior.
   - `audit` — ação, regra, prioridade, quantidade de redações e idioma detectado.
   - `latencyMs` — tempo real de execução do guardrail determinístico, em milissegundos.

As respostas do Studio Chat são resumos de auditoria seguros para PII. Os valores brutos do cofre permanecem em `localVault` e nunca aparecem em `llmPayload` nem na mensagem da IA.

---

## Antes → depois

Um pedido de cobrança que contém CPF e telefone:

**Mensagem do cliente**

```text
Preciso da segunda via do boleto. CPF 390.533.447-05, telefone (11) 98765-4321
```

**O que o LLM pode receber (`llmPayload`)**

```json
{
  "sanitizedText": "Preciso da segunda via do boleto. CPF [CPF_1], telefone [PHONE_1]",
  "queue": "billing"
}
```

**O que permanece no cofre local (`localVault`)**

```json
{
  "vaultMap": {
    "[CPF_1]": "390.533.447-05",
    "[PHONE_1]": "(11) 98765-4321"
  }
}
```

**Trilha de auditoria**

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

Se uma resposta posterior ainda contiver `[CPF_1]`, `POST /api/rehydrate` restaura o valor original a partir do cofre, no lado do servidor. O modelo nunca precisou do CPF em claro para fazer o trabalho.

No caso de fraude, a mensagem passa pela mesma redação e o fluxo para ali: `Clonaram meu cartao. CPF 529.982.247-25, email ana@loja.com` guarda `[CPF_1]` e `[EMAIL_1]` no cofre, define `action` como `escalate_human` e devolve `llmPayload: null`.

---

## Experimente localmente

```bash
npm install
cp .env.example .env
npm test
npm run typecheck
npm run build
npm run demo
npm run dev
```

Abra `http://127.0.0.1:3000`.

O playground abre em português, com um seletor PT / EN. Os cenários de um clique cobrem 2ª via de boleto com CPF, suspeita de fraude no cartão, ruído e suporte em inglês/espanhol. O resultado aparece em linguagem simples, com tokens mascarados e o cofre local lado a lado. Quem for de engenharia pode abrir **Detalhes técnicos (JSON & Rehydrate)** para ver o payload completo da API. Todo texto é renderizado apenas pelo React.

`npm run demo` imprime as quatro rotas de exemplo acima, incluindo isolamento no cofre e rehidratação.

### LangGraph Studio Chat

```bash
cp .env.example .env
npm run langgraph:serve
```

Depois abra o Studio em:

`https://smith.langchain.com/studio/?baseUrl=http://localhost:2024&render=interact&mode=graph`

O grafo aceita tanto a entrada original `{ "message": "..." }` quanto a entrada do Studio Chat `{ "messages": [...] }`. As respostas do chat são resumos de auditoria seguros para PII. Os valores brutos do cofre permanecem em `localVault` e nunca aparecem em `llmPayload` nem na mensagem da IA.

`langgraph.json` carrega `.env` por meio de `"env": ".env"`. O Studio Chat precisa de um canal `messages` que possa ser emitido como JSON Schema com `langgraph_type: "messages"`.

---

## API HTTP

### `GET /api/health`

```json
{ "status": "ok", "tracingEnabled": false }
```

### `POST /api/intake`

Valida `{ "message": string }` e devolve `{ llmPayload, localVault, audit }`.

```bash
curl -s http://127.0.0.1:3000/api/intake \
  -H "Content-Type: application/json" \
  -d '{"message":"Preciso da segunda via do boleto. CPF 390.533.447-05, telefone (11) 98765-4321"}'
```

### `POST /api/rehydrate`

Valida `{ "text": string, "vaultMap": Record<string, string> }` e devolve `{ "rehydratedText": string }`.

```bash
curl -s http://127.0.0.1:3000/api/rehydrate \
  -H "Content-Type: application/json" \
  -d '{"text":"Enviamos a segunda via para o titular do documento [CPF_1].","vaultMap":{"[CPF_1]":"390.533.447-05"}}'
```

---

## Arquitetura de segurança

- A entrada é limitada a 10.000 caracteres e o corpo da requisição a 32KB. Os handlers POST aceitam apenas `application/json`.
- Bytes nulos, Unicode invisível, overrides BiDi e caracteres de controle perigosos são removidos antes da redação.
- HTML/XSS ativo, como `<script>`, handlers de evento e URIs `javascript:`, é removido antes de montar `sanitizedText`. A API informa isso em `security.markupStripped`.
- Tokens literais enviados pelo usuário, como `[CPF_1]`, são neutralizados para `(CPF_1)` antes da redação, para que não colidam com as chaves de `localVault` nem falsifiquem a rehidratação.
- A checagem de prompt injection normaliza leetspeak, homóglifos e payloads codificados, e bloqueia delimitadores de papel e tentativas de extrair o prompt de sistema.
- Os detectores de PII usam padrões limitados, seguros contra ReDoS, e checagem de Luhn para cartões.
- `POST /api/intake` e `POST /api/rehydrate` validam os payloads com Zod e devolvem `Cache-Control: no-store`.
- A rehidratação aceita apenas chaves de placeholder no formato `/^\[[A-Z]+_\d+\]$/` e rejeita `__proto__`, `constructor` e `prototype`. `vaultMap` é limitado a 100 entradas.
- O rate limiting por IP em janela deslizante devolve `429` com `Retry-After`. `GET /api/health` fica de fora para que sondas de disponibilidade continuem alcançáveis.
- O CORS usa `ALLOWED_ORIGINS` quando definido; caso contrário, apenas a mesma origem. Origens curinga são ignoradas e nunca combinadas com credenciais.
- As respostas incluem `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` e um CSP estrito sem `unsafe-eval`. Respostas de produção também enviam HSTS.
- O playground React renderiza JSON e texto apenas pelo React. Ele nunca injeta HTML bruto.
- A camada web nunca registra valores brutos de `message` ou `vaultMap`.

Tipos de PII detectados: `EMAIL`, `CPF`, `CNPJ`, `PHONE`, `SSN`, `CARD`, `IBAN`. Segredos técnicos acidentais são redatados como `API_KEY`, `TOKEN` e `JWT`.

---

## Tracing no LangSmith sem vazamento de PII

O tracing é opcional e só no servidor. `LANGSMITH_API_KEY` nunca é exposta como `NEXT_PUBLIC_*` e nunca é devolvida por `/api/health`.

Quando `LANGSMITH_API_KEY` está definida e `LANGSMITH_TRACING=true` ou `LANGCHAIN_TRACING_V2=true`:

- A entrada roda com uma configuração de tracing segura para PII: apenas tags e metadados não sensíveis.
- A ocultação de input/output do LangSmith fica ligada para que mensagens brutas e valores do cofre não sejam rastreados.
- O handler faz flush dos callbacks com `awaitAllCallbacks()` para que os traces não se percam nas funções serverless da Vercel.

Se a chave não estiver definida, a entrada continua funcionando e `/api/health` informa `tracingEnabled: false`.

---

## Suíte de testes

```bash
npm test
npm run typecheck
```

O Vitest cobre normalização, redação, rehidratação, roteamento multilíngue, schemas do grafo/Studio, a API Next.js, tracing seguro no LangSmith, headers de segurança e checagens de vazamento zero que mantêm PII bruta fora de `llmPayload`.

| Área | Arquivos |
| --- | --- |
| Pipeline e roteamento | `tests/intakePipeline.test.ts`, `tests/multilingualRouting.test.ts`, `tests/graph.test.ts` |
| PII e rehidratação | `tests/redactPiiStep.test.ts`, `tests/globalPii.test.ts`, `tests/rehydrate.test.ts`, `tests/zeroLeak.test.ts` |
| HTTP, tracing e hardening | `tests/nextApi.test.ts`, `tests/langsmith.test.ts`, `tests/security.test.ts`, `tests/normalizeStep.test.ts`, `tests/edgeCases.test.ts` |
| Red-team / adversarial | `tests/redteam.test.ts` |

---

## CI e deploy na Vercel

Workflow do GitHub Actions: [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

Em cada pull request e em pushes para `main` ou `master` (o branch padrão deste repositório é `master`):

1. `npm ci`
2. `npm run typecheck`
3. `npm test`
4. `npm run build`

Depois que o CI passa, um push para `main` ou `master` faz o deploy em produção na Vercel. Se os GitHub Secrets da Vercel abaixo ainda não estiverem definidos, o job de deploy é pulado com sucesso e imprime um aviso. `.env` e valores secretos nunca são commitados.

### Secrets do GitHub Actions

Defina estes no repositório GitHub em **Settings → Secrets and variables → Actions**:

| Secret | Finalidade |
| --- | --- |
| `VERCEL_TOKEN` | Token pessoal ou de time da Vercel usado pelo job de deploy |
| `VERCEL_ORG_ID` | ID do time ou usuário da Vercel (`orgId` de `.vercel/project.json` depois de `vercel link`) |
| `VERCEL_PROJECT_ID` | ID do projeto na Vercel (`projectId` de `.vercel/project.json`) |

### Variáveis de ambiente da Vercel

Defina estas no projeto da Vercel em **Settings → Environment Variables**. Elas são configuração de runtime do app Next.js, e não GitHub Secrets:

| Variável | Exemplo | Finalidade |
| --- | --- | --- |
| `LANGSMITH_API_KEY` | `lsv2_...` | Chave do LangSmith no servidor. Deixe sem definir para desligar o tracing. |
| `LANGSMITH_TRACING` | `true` | Liga o tracing seguro para PII quando a chave de API está presente. |
| `LANGSMITH_PROJECT` | `pre-llm-pii-guardrail` | Nome do projeto no LangSmith. |
| `ALLOWED_ORIGINS` | `https://your-app.vercel.app` | Origens de navegador, separadas por vírgula, autorizadas a chamar a API. Use apenas origens explícitas. |

Opcionais:

- `LANGSMITH_ENDPOINT` — o padrão é `https://api.smith.langchain.com`
- `LANGCHAIN_TRACING_V2` — aceito como flag alternativa de tracing

### Deploy manual na Vercel

```bash
npx vercel
```
