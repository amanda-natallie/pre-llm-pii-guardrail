const PRESETS = {
  noise: "oi",
  fraud: "Clonaram meu cartao. CPF 529.982.247-25, email ana@loja.com",
  billing: "Preciso da segunda via do boleto. CPF 390.533.447-05",
  general: "Quero alterar o horario de entrega do pedido",
};

const messageInput = document.querySelector("#message");
const runButton = document.querySelector("#run-guardrail");
const intakeStatus = document.querySelector("#intake-status");
const decisionCard = document.querySelector("#decision-card");
const payloadCard = document.querySelector("#payload-card");
const vaultCard = document.querySelector("#vault-card");
const simulatedReply = document.querySelector("#simulated-reply");
const rehydrateButton = document.querySelector("#run-rehydrate");
const rehydrateStatus = document.querySelector("#rehydrate-status");
const rehydratedOutput = document.querySelector("#rehydrated-output");

let lastVaultMap = {};

function setBusy(button, busy) {
  button.disabled = busy;
}

function badgeFor(action) {
  if (action === "drop") {
    return { label: "DROP", className: "badge badge-drop" };
  }
  if (action === "escalate_human") {
    return { label: "ESCALATE TO HUMAN", className: "badge badge-escalate" };
  }
  return { label: "ALLOW LLM", className: "badge badge-allow" };
}

function renderDecision(audit) {
  const badge = badgeFor(audit.action);
  decisionCard.innerHTML = `
    <h2>Decision & Audit</h2>
    <div class="${badge.className}">${badge.label}</div>
    <div class="meta">
      <div><span>Matched rule</span><strong>${audit.matchedRule}</strong></div>
      <div><span>Redactions</span><strong>${audit.redactionsCount}</strong></div>
      <div><span>Priority</span><strong>${audit.priority}</strong></div>
    </div>
  `;
}

function renderPayload(llmPayload) {
  if (llmPayload === null) {
    payloadCard.innerHTML = `
      <h2>llmPayload</h2>
      <p class="hint">Blocked — 0 tokens spent</p>
      <pre>null</pre>
    `;
    return;
  }

  payloadCard.innerHTML = `
    <h2>llmPayload</h2>
    <p class="hint safe-hint">Safe to send to an LLM</p>
    <pre>${JSON.stringify(llmPayload, null, 2)}</pre>
  `;
}

function renderVault(localVault) {
  vaultCard.innerHTML = `
    <h2>localVault</h2>
    <p class="hint vault-hint">Server-only, never sent to LLM</p>
    <pre>${JSON.stringify(localVault, null, 2)}</pre>
  `;
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error ?? "Request failed");
  }
  return payload;
}

async function runGuardrail(message) {
  setBusy(runButton, true);
  intakeStatus.textContent = "Running guardrail…";
  try {
    const result = await postJson("/api/intake", { message });
    lastVaultMap = result.localVault.vaultMap;
    const firstPlaceholder = Object.keys(lastVaultMap)[0];
    if (firstPlaceholder) {
      simulatedReply.value = `We sent the invoice to ${firstPlaceholder}`;
    }
    renderDecision(result.audit);
    renderPayload(result.llmPayload);
    renderVault(result.localVault);
    intakeStatus.textContent = "Guardrail finished.";
  } catch (error) {
    intakeStatus.textContent =
      error instanceof Error ? error.message : "Could not run the guardrail.";
  } finally {
    setBusy(runButton, false);
  }
}

document.querySelectorAll("[data-preset]").forEach((button) => {
  button.addEventListener("click", () => {
    const preset = button.getAttribute("data-preset");
    const text = PRESETS[preset];
    messageInput.value = text;
    void runGuardrail(text);
  });
});

runButton.addEventListener("click", () => {
  void runGuardrail(messageInput.value);
});

rehydrateButton.addEventListener("click", async () => {
  setBusy(rehydrateButton, true);
  rehydrateStatus.textContent = "Rehydrating…";
  try {
    const result = await postJson("/api/rehydrate", {
      text: simulatedReply.value,
      vaultMap: lastVaultMap,
    });
    rehydratedOutput.textContent = result.rehydratedText;
    rehydratedOutput.classList.remove("empty");
    rehydrateStatus.textContent = "Reply restored.";
  } catch (error) {
    rehydrateStatus.textContent =
      error instanceof Error ? error.message : "Could not rehydrate the reply.";
  } finally {
    setBusy(rehydrateButton, false);
  }
});
