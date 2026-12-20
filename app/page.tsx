"use client";

import { useEffect, useMemo, useState } from "react";
import {
  COPY,
  LOCALE_STORAGE_KEY,
  PRESETS,
  PRIMARY_PRESETS,
  type PresetId,
  type UiLocale,
} from "./playground/copy.ts";
import { MaskedText } from "./playground/maskedText.tsx";

type IntakeAction = "drop" | "escalate_human" | "allow_llm";
type IntakePriority = "low" | "normal" | "critical";
type IntakeRule =
  | "drop_noise"
  | "fraud_escalation"
  | "route_billing"
  | "route_general";

type IntakeAudit = {
  action: IntakeAction;
  allowLlm: boolean;
  priority: IntakePriority;
  redactionsCount: number;
  matchedRule: IntakeRule;
  detectedLocale: string;
};

type IntakeResult = {
  llmPayload: { sanitizedText: string; queue: string } | null;
  localVault: { vaultMap: Record<string, string> };
  audit: IntakeAudit;
};

const LOCALES: UiLocale[] = ["pt", "en"];
const PIPELINE_STEPS = ["normalize", "redact", "route", "output"] as const;
const MAX_MESSAGE_LENGTH = 10_000;

function isUiLocale(value: string | null): value is UiLocale {
  return value === "pt" || value === "en";
}

function isIntakeAction(value: unknown): value is IntakeAction {
  return value === "drop" || value === "escalate_human" || value === "allow_llm";
}

function isIntakePriority(value: unknown): value is IntakePriority {
  return value === "low" || value === "normal" || value === "critical";
}

function isIntakeRule(value: unknown): value is IntakeRule {
  return (
    value === "drop_noise" ||
    value === "fraud_escalation" ||
    value === "route_billing" ||
    value === "route_general"
  );
}

function isIntakeResult(value: unknown): value is IntakeResult {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Partial<IntakeResult>;
  const audit = candidate.audit;
  const vault = candidate.localVault;
  if (
    typeof audit !== "object" ||
    audit === null ||
    typeof vault !== "object" ||
    vault === null ||
    typeof vault.vaultMap !== "object" ||
    vault.vaultMap === null
  ) {
    return false;
  }
  if (
    !isIntakeAction(audit.action) ||
    !isIntakePriority(audit.priority) ||
    !isIntakeRule(audit.matchedRule)
  ) {
    return false;
  }
  if (candidate.llmPayload === null) {
    return true;
  }
  return (
    typeof candidate.llmPayload === "object" &&
    candidate.llmPayload !== null &&
    typeof candidate.llmPayload.sanitizedText === "string"
  );
}

function simulatedReplyFor(locale: UiLocale, placeholder: string): string {
  return COPY[locale].simulatedTemplate.replace("[PLACEHOLDER]", placeholder);
}

function errorMessageForStatus(
  locale: UiLocale,
  status: number,
  fallback: string,
): string {
  const errors = COPY[locale].errors;
  if (status === 413) {
    return errors.tooLarge;
  }
  if (status === 429) {
    return errors.rateLimited;
  }
  if (status === 400) {
    return errors.invalid;
  }
  if (status >= 500) {
    return errors.failed;
  }
  return fallback;
}

function decisionClass(action: IntakeAction): string {
  if (action === "drop") {
    return "decision decision-drop";
  }
  if (action === "escalate_human") {
    return "decision decision-escalate";
  }
  return "decision decision-allow";
}

export default function PlaygroundPage() {
  const [locale, setLocale] = useState<UiLocale>("pt");
  const copy = COPY[locale];
  const [message, setMessage] = useState("");
  const [intakeStatus, setIntakeStatus] = useState("");
  const [rehydrateStatus, setRehydrateStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<IntakeResult | null>(null);
  const [simulatedReply, setSimulatedReply] = useState(
    simulatedReplyFor("pt", "[EMAIL_1]"),
  );
  const [rehydratedText, setRehydratedText] = useState("");
  const [tracingEnabled, setTracingEnabled] = useState(false);

  const vaultEntries = useMemo(
    () => Object.entries(result?.localVault.vaultMap ?? {}),
    [result],
  );
  const resultJson = useMemo(
    () => (result === null ? "" : JSON.stringify(result, null, 2)),
    [result],
  );

  useEffect(() => {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isUiLocale(stored)) {
      setLocale(stored);
      setSimulatedReply(simulatedReplyFor(stored, "[EMAIL_1]"));
      document.documentElement.lang = stored === "pt" ? "pt-BR" : "en";
      return;
    }
    document.documentElement.lang = "pt-BR";
  }, []);

  useEffect(() => {
    void fetch("/api/health")
      .then(async (response) => {
        const body = (await response.json()) as { tracingEnabled?: boolean };
        setTracingEnabled(body.tracingEnabled === true);
      })
      .catch(() => {
        setTracingEnabled(false);
      });
  }, []);

  function changeLocale(nextLocale: UiLocale): void {
    setLocale(nextLocale);
    setIntakeStatus("");
    setRehydrateStatus("");
    const firstPlaceholder = Object.keys(result?.localVault.vaultMap ?? {})[0];
    setSimulatedReply(
      simulatedReplyFor(nextLocale, firstPlaceholder ?? "[EMAIL_1]"),
    );
    window.localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale);
    document.documentElement.lang = nextLocale === "pt" ? "pt-BR" : "en";
  }

  async function runGuardrail(nextMessage: string): Promise<void> {
    setBusy(true);
    setIntakeStatus(copy.running);
    setRehydratedText("");
    setRehydrateStatus("");
    try {
      const response = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: nextMessage }),
      });
      const payload = (await response.json()) as unknown;
      if (!response.ok || !isIntakeResult(payload)) {
        throw new Error(
          errorMessageForStatus(locale, response.status, copy.requestFailed),
        );
      }
      setResult(payload);
      const firstPlaceholder = Object.keys(payload.localVault.vaultMap)[0];
      if (firstPlaceholder) {
        setSimulatedReply(simulatedReplyFor(locale, firstPlaceholder));
      }
      setIntakeStatus(copy.finished);
    } catch (error) {
      setIntakeStatus(
        error instanceof Error ? error.message : copy.requestFailed,
      );
    } finally {
      setBusy(false);
    }
  }

  async function runPreset(preset: PresetId): Promise<void> {
    const text = PRESETS[preset];
    setMessage(text);
    await runGuardrail(text);
  }

  async function runRehydrate(): Promise<void> {
    setBusy(true);
    setRehydrateStatus(copy.rehydrating);
    try {
      const response = await fetch("/api/rehydrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: simulatedReply,
          vaultMap: result?.localVault.vaultMap ?? {},
        }),
      });
      const payload = (await response.json()) as {
        rehydratedText?: string;
        error?: string;
      };
      if (!response.ok || payload.rehydratedText === undefined) {
        throw new Error(
          errorMessageForStatus(locale, response.status, copy.requestFailed),
        );
      }
      setRehydratedText(payload.rehydratedText);
      setRehydrateStatus(copy.rehydrated);
    } catch (error) {
      setRehydrateStatus(
        error instanceof Error ? error.message : copy.requestFailed,
      );
    } finally {
      setBusy(false);
    }
  }

  const decision = result === null ? null : copy.decisions[result.audit.action];

  return (
    <main className="shell" aria-busy={busy}>
      <div className="hero-row">
        <div className="locale-toggle" role="group" aria-label={copy.language}>
          {LOCALES.map((code) => (
            <button
              key={code}
              type="button"
              className={locale === code ? "active" : undefined}
              aria-pressed={locale === code}
              onClick={() => changeLocale(code)}
            >
              {code === "pt" ? copy.localePt : copy.localeEn}
            </button>
          ))}
        </div>
        <span
          className={`trace-badge ${tracingEnabled ? "trace-on" : "trace-off"}`}
        >
          {tracingEnabled ? copy.tracingOn : copy.tracingOff}
        </span>
      </div>

      <header className="hero">
        <h1>{copy.title}</h1>
        <p>{copy.subtitle}</p>
        <ul className="value-list">
          <li>{copy.values.privacy}</li>
          <li>{copy.values.cost}</li>
          <li>{copy.values.fraud}</li>
        </ul>
      </header>

      <section className="composer" aria-labelledby="try-title">
        <h2 id="try-title">{copy.tryTitle}</h2>
        <p className="section-help">{copy.tryHelp}</p>
        <div className="presets" role="group" aria-label={copy.tryTitle}>
          {PRIMARY_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={busy}
              onClick={() => {
                void runPreset(preset);
              }}
            >
              {copy.presets[preset]}
            </button>
          ))}
        </div>
        <label htmlFor="message">{copy.composer}</label>
        <textarea
          id="message"
          rows={5}
          value={message}
          placeholder={copy.placeholder}
          maxLength={MAX_MESSAGE_LENGTH}
          onChange={(event) => setMessage(event.target.value)}
        />
        <div className="composer-actions">
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => {
              void runGuardrail(message);
            }}
          >
            {copy.run}
          </button>
          <p className="status" role="status">
            {intakeStatus}
          </p>
        </div>
      </section>

      <section className="story" aria-live="polite">
        {result === null || decision === null ? (
          <article className="decision decision-empty">
            <h2>{copy.decisionEmptyTitle}</h2>
            <p>{copy.decisionEmpty}</p>
          </article>
        ) : (
          <>
            <article className={decisionClass(result.audit.action)}>
              <div className="decision-top">
                <h2>{decision.title}</h2>
                <span className={`priority priority-${result.audit.priority}`}>
                  {copy.priority}: {copy.priorities[result.audit.priority]}
                </span>
              </div>
              <p>{decision.reason}</p>
            </article>

            <article className="pipeline" aria-labelledby="pipeline-title">
              <h2 id="pipeline-title">{copy.pipelineTitle}</h2>
              <ol className="stepper">
                {PIPELINE_STEPS.map((step, index) => (
                  <li key={step} className="step step-done">
                    <span className="step-index">{index + 1}</span>
                    <span className="step-label">{copy.steps[step]}</span>
                    {step === "route" ? (
                      <span className="step-branch">
                        {copy.branches[result.audit.matchedRule]}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            </article>

            <div className="compare">
              <article className="panel panel-safe">
                <h2>{copy.aiReceives}</h2>
                <p className="hint safe-hint">
                  {result.llmPayload === null
                    ? copy.aiReceivesBlocked
                    : copy.aiReceivesSafe}
                </p>
                {result.llmPayload === null ? (
                  <p className="blocked-call">{copy.blockedPayload}</p>
                ) : (
                  <MaskedText text={result.llmPayload.sanitizedText} />
                )}
              </article>

              <article className="panel panel-vault">
                <h2>{copy.vaultTitle}</h2>
                <p className="hint vault-hint">{copy.vaultHelp}</p>
                {vaultEntries.length === 0 ? (
                  <p className="empty">{copy.vaultEmpty}</p>
                ) : (
                  <ul className="vault-list">
                    {vaultEntries.map(([placeholder, original]) => (
                      <li key={placeholder}>
                        <span className="token-pill">{placeholder}</span>
                        <span className="vault-arrow" aria-hidden="true">
                          →
                        </span>
                        <span>
                          <span className="sr-only">{copy.originalValue}: </span>
                          {original}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            </div>
          </>
        )}
      </section>

      <details className="technical">
        <summary>{copy.technical}</summary>
        <p className="section-help">{copy.technicalHelp}</p>
        <div className="technical-actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void runPreset("xss");
            }}
          >
            {copy.presets.xss}
          </button>
        </div>
        <h2>{copy.jsonTitle}</h2>
        {result === null ? (
          <p className="empty">{copy.jsonEmpty}</p>
        ) : (
          <pre>{resultJson}</pre>
        )}

        <div className="rehydrate">
          <h2>{copy.rehydrate}</h2>
          <p>{copy.rehydrateHelp}</p>
          <label htmlFor="simulated-reply">{copy.simulated}</label>
          <textarea
            id="simulated-reply"
            rows={3}
            value={simulatedReply}
            maxLength={MAX_MESSAGE_LENGTH}
            onChange={(event) => setSimulatedReply(event.target.value)}
          />
          <div className="composer-actions">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => {
                void runRehydrate();
              }}
            >
              {copy.rehydrateRun}
            </button>
            <p className="status" role="status">
              {rehydrateStatus}
            </p>
          </div>
          <pre className={`rehydrated ${rehydratedText ? "" : "empty"}`}>
            {rehydratedText || copy.rehydrateEmpty}
          </pre>
        </div>
      </details>
    </main>
  );
}
