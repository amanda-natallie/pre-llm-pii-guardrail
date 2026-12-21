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
import {
  isIntakeResult,
  readJsonResponse,
  type IntakeAction,
  type IntakeResult,
} from "./playground/intakeResult.ts";
import { MaskedText } from "./playground/maskedText.tsx";

const LOCALES: UiLocale[] = ["pt", "en"];
const PIPELINE_STEPS = ["normalize", "redact", "route", "output"] as const;
const MAX_MESSAGE_LENGTH = 10_000;

function isUiLocale(value: string | null): value is UiLocale {
  return value === "pt" || value === "en";
}

function formatLatency(latencyMs: number): string {
  if (latencyMs < 1) {
    return "< 1 ms";
  }
  return `${latencyMs.toFixed(2)} ms`;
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

function decisionClass(
  action: IntakeAction,
  matchedRule: IntakeResult["audit"]["matchedRule"],
): string {
  if (matchedRule === "block_prompt_injection") {
    return "decision decision-drop";
  }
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
  const [activePreset, setActivePreset] = useState<PresetId | null>(null);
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
    if (result === null) {
      return;
    }
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    document.getElementById("decision-panel")?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  }, [result]);

  useEffect(() => {
    void fetch("/api/health")
      .then(async (response) => {
        if (!response.ok) {
          setTracingEnabled(false);
          return;
        }
        const body = (await readJsonResponse(response)) as {
          tracingEnabled?: boolean;
        };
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
    setResult(null);
    setRehydratedText("");
    setRehydrateStatus("");
    try {
      const response = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: nextMessage }),
      });
      const payload = await readJsonResponse(response);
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
      const knownErrors = new Set<string>([
        copy.errors.tooLarge,
        copy.errors.rateLimited,
        copy.errors.invalid,
        copy.errors.failed,
        copy.requestFailed,
      ]);
      setIntakeStatus(
        error instanceof Error && knownErrors.has(error.message)
          ? error.message
          : copy.requestFailed,
      );
    } finally {
      setBusy(false);
    }
  }

  async function runPreset(preset: PresetId): Promise<void> {
    const text = PRESETS[preset];
    setActivePreset(preset);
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
      const payload = (await readJsonResponse(response)) as {
        rehydratedText?: string;
      };
      if (!response.ok || typeof payload.rehydratedText !== "string") {
        throw new Error(
          errorMessageForStatus(locale, response.status, copy.requestFailed),
        );
      }
      setRehydratedText(payload.rehydratedText);
      setRehydrateStatus(copy.rehydrated);
    } catch (error) {
      const knownErrors = new Set<string>([
        copy.errors.tooLarge,
        copy.errors.rateLimited,
        copy.errors.invalid,
        copy.errors.failed,
        copy.requestFailed,
      ]);
      setRehydrateStatus(
        error instanceof Error && knownErrors.has(error.message)
          ? error.message
          : copy.requestFailed,
      );
    } finally {
      setBusy(false);
    }
  }

  const decision =
    result === null
      ? null
      : result.audit.matchedRule === "block_prompt_injection"
        ? copy.decisions.block_prompt_injection
        : copy.decisions[result.audit.action];

  return (
    <main className="shell" aria-busy={busy}>
      <a className="skip-link" href="#try-title">
        {copy.skip}
      </a>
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
              className={activePreset === preset ? "active" : undefined}
              aria-pressed={activePreset === preset}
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
          onChange={(event) => {
            setActivePreset(null);
            setMessage(event.target.value);
          }}
        />
        <div className="composer-actions">
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => {
              setActivePreset(null);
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
            <article
              id="decision-panel"
              className={decisionClass(
                result.audit.action,
                result.audit.matchedRule,
              )}
            >
              <div className="decision-top">
                <h2>{decision.title}</h2>
                <span className="decision-badges">
                  <span className={`priority priority-${result.audit.priority}`}>
                    {copy.priority}: {copy.priorities[result.audit.priority]}
                  </span>
                  <span className="latency-badge">
                    {copy.latency}: {formatLatency(result.latencyMs)}
                  </span>
                </span>
              </div>
              <p>{decision.reason}</p>
              {result.security.markupStripped ? (
                <p className="security-flag">{copy.markupStripped}</p>
              ) : null}
              {result.security.secretsRedacted ? (
                <p className="security-flag">{copy.secretsRedacted}</p>
              ) : null}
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
