export type IntakeAction = "drop" | "escalate_human" | "allow_llm";
export type IntakePriority = "low" | "normal" | "critical";
export type IntakeRule =
  | "drop_noise"
  | "block_prompt_injection"
  | "fraud_escalation"
  | "route_billing"
  | "route_general";

export type IntakeAudit = {
  action: IntakeAction;
  allowLlm: boolean;
  priority: IntakePriority;
  redactionsCount: number;
  matchedRule: IntakeRule;
  detectedLocale: string;
};

export type IntakeResult = {
  llmPayload: { sanitizedText: string; queue: string } | null;
  localVault: { vaultMap: Record<string, string> };
  audit: IntakeAudit;
  latencyMs: number;
  security: {
    markupStripped: boolean;
    invisibleCharsStripped: boolean;
    placeholdersNeutralized: boolean;
    injectionBlocked: boolean;
    secretsRedacted: boolean;
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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
    value === "block_prompt_injection" ||
    value === "fraud_escalation" ||
    value === "route_billing" ||
    value === "route_general"
  );
}

function isStringMap(value: unknown): value is Record<string, string> {
  if (!isRecord(value)) {
    return false;
  }
  return Object.values(value).every((entry) => typeof entry === "string");
}

export function isIntakeResult(value: unknown): value is IntakeResult {
  if (!isRecord(value) || !isRecord(value.audit) || !isRecord(value.localVault)) {
    return false;
  }
  if (!isStringMap(value.localVault.vaultMap)) {
    return false;
  }
  if (
    !isIntakeAction(value.audit.action) ||
    !isIntakePriority(value.audit.priority) ||
    !isIntakeRule(value.audit.matchedRule)
  ) {
    return false;
  }
  if (typeof value.latencyMs !== "number" || value.latencyMs < 0) {
    return false;
  }
  if (!isRecord(value.security)) {
    return false;
  }
  if (value.llmPayload === null) {
    return true;
  }
  return (
    isRecord(value.llmPayload) &&
    typeof value.llmPayload.sanitizedText === "string"
  );
}

export async function readJsonResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new Error("invalid-json");
  }
  return (await response.json()) as unknown;
}
