"use client";

import { useEffect, useMemo, useState } from "react";
import { COPY, PRESETS, type PresetId, type UiLocale } from "./playground/copy.ts";

type IntakeAudit = {
  action: "drop" | "escalate_human" | "allow_llm";
  allowLlm: boolean;
  priority: string;
  redactionsCount: number;
  matchedRule: string;
  detectedLocale: string;
};

type IntakeResult = {
  llmPayload: { sanitizedText: string; queue: string } | null;
  localVault: { vaultMap: Record<string, string> };
  audit: IntakeAudit;
};

const LOCALES: UiLocale[] = ["pt", "en", "es"];
const PRESET_IDS: PresetId[] = ["noise", "fraud", "billing", "general", "xss"];

function badgeClass(action: IntakeAudit["action"]): string {
  if (action === "drop") {
    return "badge badge-drop";
  }
  if (action === "escalate_human") {
    return "badge badge-escalate";
  }
  return "badge badge-allow";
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
    "We sent the invoice to [EMAIL_1]",
  );
  const [rehydratedText, setRehydratedText] = useState("");
  const [tracingEnabled, setTracingEnabled] = useState(false);

  const vaultMap = result?.localVault.vaultMap ?? {};
  const vaultPreview = useMemo(
    () => JSON.stringify(result?.localVault ?? {}, null, 2),
    [result],
  );
  const payloadPreview = useMemo(
    () => JSON.stringify(result?.llmPayload ?? null, null, 2),
    [result],
  );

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

  async function runGuardrail(nextMessage: string): Promise<void> {
    setBusy(true);
    setIntakeStatus(copy.running);
    try {
      const response = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: nextMessage }),
      });
      const payload = (await response.json()) as IntakeResult & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Request failed");
      }
      setResult(payload);
      const firstPlaceholder = Object.keys(payload.localVault.vaultMap)[0];
      if (firstPlaceholder) {
        setSimulatedReply(`We sent the invoice to ${firstPlaceholder}`);
      }
      setIntakeStatus(copy.finished);
    } catch (error) {
      setIntakeStatus(error instanceof Error ? error.message : "Request failed");
    } finally {
      setBusy(false);
    }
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
          vaultMap,
        }),
      });
      const payload = (await response.json()) as {
        rehydratedText?: string;
        error?: string;
      };
      if (!response.ok || payload.rehydratedText === undefined) {
        throw new Error(payload.error ?? "Request failed");
      }
      setRehydratedText(payload.rehydratedText);
      setRehydrateStatus(copy.rehydrated);
    } catch (error) {
      setRehydrateStatus(
        error instanceof Error ? error.message : "Request failed",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <div className="hero-row">
        <div className="locale-toggle" role="group" aria-label={copy.language}>
          {LOCALES.map((code) => (
            <button
              key={code}
              type="button"
              className={locale === code ? "active" : undefined}
              onClick={() => setLocale(code)}
            >
              {code.toUpperCase()}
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
      </header>

      <section className="composer" aria-labelledby="composer-title">
        <h2 id="composer-title">{copy.composer}</h2>
        <div className="presets" role="group" aria-label={copy.composer}>
          {PRESET_IDS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                const text = PRESETS[locale][preset];
                setMessage(text);
                void runGuardrail(text);
              }}
            >
              {copy.presets[preset]}
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor="message">
          {copy.composer}
        </label>
        <textarea
          id="message"
          rows={6}
          value={message}
          placeholder={copy.placeholder}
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

      <section className="results" aria-live="polite">
        <article className="card">
          <h2>{copy.decision}</h2>
          {result === null ? (
            <p className="empty">{copy.decisionEmpty}</p>
          ) : (
            <>
              <div className={badgeClass(result.audit.action)}>
                {result.audit.action}
              </div>
              <div className="meta">
                <div>
                  <span>{copy.action}</span>
                  <strong>{result.audit.action}</strong>
                </div>
                <div>
                  <span>{copy.locale}</span>
                  <strong>{result.audit.detectedLocale}</strong>
                </div>
                <div>
                  <span>{copy.priority}</span>
                  <strong>{result.audit.priority}</strong>
                </div>
                <div>
                  <span>{copy.redactions}</span>
                  <strong>{result.audit.redactionsCount}</strong>
                </div>
                <div>
                  <span>{copy.matchedRule}</span>
                  <strong>{result.audit.matchedRule}</strong>
                </div>
              </div>
            </>
          )}
        </article>

        <article className="card card-safe">
          <h2>{copy.payload}</h2>
          {result === null ? (
            <p className="empty">{copy.payloadEmpty}</p>
          ) : (
            <>
              <p className="hint safe-hint">
                {result.llmPayload === null
                  ? copy.payloadBlocked
                  : copy.payloadSafe}
              </p>
              <pre>{payloadPreview}</pre>
            </>
          )}
        </article>

        <article className="card card-vault">
          <h2>{copy.vault}</h2>
          {result === null ? (
            <p className="empty">{copy.vaultEmpty}</p>
          ) : (
            <>
              <p className="hint vault-hint">{copy.vaultWarning}</p>
              <pre>{vaultPreview}</pre>
            </>
          )}
        </article>
      </section>

      <section className="rehydrate" aria-labelledby="rehydrate-title">
        <h2 id="rehydrate-title">{copy.rehydrate}</h2>
        <p>{copy.rehydrateHelp}</p>
        <label htmlFor="simulated-reply">{copy.simulated}</label>
        <textarea
          id="simulated-reply"
          rows={3}
          value={simulatedReply}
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
      </section>
    </main>
  );
}
