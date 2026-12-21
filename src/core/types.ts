export type SecurityFlags = {
  markupStripped: boolean;
  invisibleCharsStripped: boolean;
  placeholdersNeutralized: boolean;
};

export type NormalizeOutput = {
  text: string;
  originalLength: number;
  security: SecurityFlags;
};

export type VaultMap = Record<string, string>;

export type RedactPiiOutput = {
  sanitizedText: string;
  vaultMap: VaultMap;
  redactionsCount: number;
};

export type IntakeState = {
  sanitizedText: string;
  vaultMap: VaultMap;
  redactionsCount: number;
  security: SecurityFlags;
};

export type IntakeAction = "drop" | "escalate_human" | "allow_llm";
export type IntakePriority = "low" | "normal" | "critical";
export type IntakeQueue = "billing" | "general_support";
export type DetectedLocale = "pt" | "en" | "es" | "unknown";
export type IntakeRule =
  | "drop_noise"
  | "block_prompt_injection"
  | "fraud_escalation"
  | "route_billing"
  | "route_general";

export type RoutedIntakeState = IntakeState & {
  action: IntakeAction;
  allowLlm: boolean;
  priority: IntakePriority;
  matchedRule: IntakeRule;
  queue: IntakeQueue | null;
  detectedLocale: DetectedLocale;
};

export type LlmPayload = {
  sanitizedText: string;
  queue: IntakeQueue;
};

export type IntakeResult = {
  llmPayload: LlmPayload | null;
  localVault: {
    vaultMap: VaultMap;
  };
  audit: {
    action: IntakeAction;
    allowLlm: boolean;
    priority: IntakePriority;
    redactionsCount: number;
    matchedRule: IntakeRule;
    detectedLocale: DetectedLocale;
  };
  latencyMs: number;
  security: SecurityFlags & {
    injectionBlocked: boolean;
    secretsRedacted: boolean;
  };
};
