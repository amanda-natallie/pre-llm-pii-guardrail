import { RunnableBranch, RunnableLambda } from "@langchain/core/runnables";
import { detectLocale } from "../locale.ts";
import { detectPromptInjection } from "../promptInjection.ts";
import { intakeStateSchema, routedIntakeStateSchema } from "../schemas.ts";
import { foldText } from "../text.ts";
import type {
  IntakeState,
  IntakeQueue,
  RoutedIntakeState,
} from "../types.ts";

const DROP_GREETINGS = new Set([
  "oi",
  "ola",
  "teste",
  "hi",
  "hello",
  "hola",
  "test",
]);
const FRAUD_TERMS = [
  "fraude",
  "golpe",
  "clonaram",
  "nao reconheco compra",
  "invasao",
  "fraud",
  "scam",
  "stolen card",
  "unauthorized",
  "phishing",
  "estafa",
  "clonaron",
  "robo",
];
const BILLING_TERMS = [
  "boleto",
  "fatura",
  "estorno",
  "cobranca",
  "pix",
  "invoice",
  "billing",
  "refund",
  "chargeback",
  "factura",
  "reembolso",
];

function foldedSanitizedText(state: IntakeState): string {
  return foldText(state.sanitizedText);
}

function containsAnyTerm(text: string, terms: readonly string[]): boolean {
  return terms.some((term) => text.includes(term));
}

function isPromptInjection(state: IntakeState): boolean {
  return detectPromptInjection(state.sanitizedText);
}

function isDropNoise(state: IntakeState): boolean {
  const folded = foldedSanitizedText(state);
  return (
    folded.length === 0 || folded.length < 5 || DROP_GREETINGS.has(folded)
  );
}

function isFraudEscalation(state: IntakeState): boolean {
  return containsAnyTerm(foldedSanitizedText(state), FRAUD_TERMS);
}

function isBillingRoute(state: IntakeState): boolean {
  return containsAnyTerm(foldedSanitizedText(state), BILLING_TERMS);
}

function withRoute(
  state: IntakeState,
  route: Omit<RoutedIntakeState, keyof IntakeState | "detectedLocale">,
): RoutedIntakeState {
  const parsed = intakeStateSchema.parse(state);
  return routedIntakeStateSchema.parse({
    ...parsed,
    ...route,
    detectedLocale: detectLocale(parsed.sanitizedText),
    security: parsed.security,
  });
}

const dropRoute = RunnableLambda.from((state: IntakeState): RoutedIntakeState =>
  withRoute(state, {
    action: "drop",
    allowLlm: false,
    priority: "low",
    matchedRule: "drop_noise",
    queue: null,
  }),
);

const injectionRoute = RunnableLambda.from(
  (state: IntakeState): RoutedIntakeState =>
    withRoute(state, {
      action: "drop",
      allowLlm: false,
      priority: "critical",
      matchedRule: "block_prompt_injection",
      queue: null,
    }),
);

const escalateRoute = RunnableLambda.from(
  (state: IntakeState): RoutedIntakeState =>
    withRoute(state, {
      action: "escalate_human",
      allowLlm: false,
      priority: "critical",
      matchedRule: "fraud_escalation",
      queue: null,
    }),
);

const billingRoute = RunnableLambda.from(
  (state: IntakeState): RoutedIntakeState =>
    withRoute(state, {
      action: "allow_llm",
      allowLlm: true,
      priority: "normal",
      matchedRule: "route_billing",
      queue: "billing" satisfies IntakeQueue,
    }),
);

const generalRoute = RunnableLambda.from(
  (state: IntakeState): RoutedIntakeState =>
    withRoute(state, {
      action: "allow_llm",
      allowLlm: true,
      priority: "normal",
      matchedRule: "route_general",
      queue: "general_support" satisfies IntakeQueue,
    }),
);

export type RouteNodeName =
  | "drop_node"
  | "block_injection_node"
  | "escalate_human_node"
  | "billing_node"
  | "general_support_node";

export function selectRouteNode(state: IntakeState): RouteNodeName {
  if (isPromptInjection(state)) {
    return "block_injection_node";
  }
  if (isDropNoise(state)) {
    return "drop_node";
  }
  if (isFraudEscalation(state)) {
    return "escalate_human_node";
  }
  if (isBillingRoute(state)) {
    return "billing_node";
  }
  return "general_support_node";
}

export const routeBranch: RunnableBranch<IntakeState, RoutedIntakeState> =
  RunnableBranch.from([
    [(state: IntakeState) => isPromptInjection(state), injectionRoute],
    [(state: IntakeState) => isDropNoise(state), dropRoute],
    [(state: IntakeState) => isFraudEscalation(state), escalateRoute],
    [(state: IntakeState) => isBillingRoute(state), billingRoute],
    generalRoute,
  ]);
