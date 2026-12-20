import {
  AIMessage,
  HumanMessage,
  type BaseMessage,
} from "@langchain/core/messages";
import {
  END,
  MessagesZodMeta,
  START,
  StateGraph,
} from "@langchain/langgraph";
import { withLangGraph } from "@langchain/langgraph/zod";
import { z } from "zod";
import {
  detectedLocaleSchema,
  intakeActionSchema,
  intakePrioritySchema,
  intakeQueueSchema,
  intakeResultSchema,
  intakeRuleSchema,
  llmPayloadSchema,
  vaultMapSchema,
} from "./schemas.ts";
import { formatOutputStep } from "./steps/formatOutputStep.ts";
import { normalizeStep } from "./steps/normalizeStep.ts";
import { redactPiiStep } from "./steps/redactPiiStep.ts";
import {
  routeBranch,
  selectRouteNode,
} from "./steps/routeBranch.ts";
import type { IntakeResult, IntakeState, RoutedIntakeState } from "./types.ts";

const GraphInputSchema = z.object({
  message: z.string().optional(),
  messages: z.custom<BaseMessage[]>().optional(),
});

const GraphStateSchema = z.object({
  message: z.string().default(""),
  messages: withLangGraph(z.custom<BaseMessage[]>(), MessagesZodMeta),
  text: z.string().default(""),
  originalLength: z.number().int().nonnegative().default(0),
  sanitizedText: z.string().default(""),
  vaultMap: vaultMapSchema.default({}),
  redactionsCount: z.number().int().nonnegative().default(0),
  action: intakeActionSchema.default("drop"),
  allowLlm: z.boolean().default(false),
  priority: intakePrioritySchema.default("low"),
  matchedRule: intakeRuleSchema.default("drop_noise"),
  detectedLocale: detectedLocaleSchema.default("unknown"),
  queue: intakeQueueSchema.nullable().default(null),
  llmPayload: llmPayloadSchema.nullable().default(null),
  localVault: z
    .object({
      vaultMap: vaultMapSchema,
    })
    .default({ vaultMap: {} }),
  audit: z
    .object({
      action: intakeActionSchema,
      allowLlm: z.boolean(),
      priority: intakePrioritySchema,
      redactionsCount: z.number().int().nonnegative(),
      matchedRule: intakeRuleSchema,
      detectedLocale: detectedLocaleSchema,
    })
    .default({
      action: "drop",
      allowLlm: false,
      priority: "low",
      redactionsCount: 0,
      matchedRule: "drop_noise",
      detectedLocale: "unknown",
    }),
});

const GraphOutputSchema = intakeResultSchema.extend({
  messages: z.custom<BaseMessage[]>().default([]),
});

export type GraphState = z.infer<typeof GraphStateSchema>;

function messageContentToText(content: BaseMessage["content"]): string {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }

  return content
    .map((part) => {
      if (typeof part === "string") {
        return part;
      }
      if (
        typeof part === "object" &&
        part !== null &&
        "text" in part &&
        typeof part.text === "string"
      ) {
        return part.text;
      }
      return "";
    })
    .join("");
}

function isHumanMessage(message: BaseMessage): boolean {
  return (
    message instanceof HumanMessage ||
    message.getType?.() === "human" ||
    (message as { _getType?: () => string })._getType?.() === "human"
  );
}

export function resolveGraphMessage(state: {
  message?: string;
  messages?: BaseMessage[];
}): string {
  if (typeof state.message === "string" && state.message.length > 0) {
    return state.message;
  }

  const messages = state.messages ?? [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const candidate = messages[index];
    if (candidate !== undefined && isHumanMessage(candidate)) {
      return messageContentToText(candidate.content);
    }
  }

  return typeof state.message === "string" ? state.message : "";
}

export function summarizeAuditForChat(result: IntakeResult): string {
  const payloadLine =
    result.llmPayload === null
      ? "llmPayload: blocked"
      : `llmPayload.sanitizedText: ${result.llmPayload.sanitizedText}`;

  return [
    `action: ${result.audit.action}`,
    `matchedRule: ${result.audit.matchedRule}`,
    `priority: ${result.audit.priority}`,
    `redactionsCount: ${result.audit.redactionsCount}`,
    `detectedLocale: ${result.audit.detectedLocale}`,
    payloadLine,
  ].join("\n");
}

function toIntakeState(state: GraphState): IntakeState {
  return {
    sanitizedText: state.sanitizedText,
    vaultMap: state.vaultMap,
    redactionsCount: state.redactionsCount,
  };
}

function toRoutedState(state: GraphState): RoutedIntakeState {
  return {
    ...toIntakeState(state),
    action: state.action,
    allowLlm: state.allowLlm,
    priority: state.priority,
    matchedRule: state.matchedRule,
    queue: state.queue,
    detectedLocale: state.detectedLocale,
  };
}

async function applyRoute(state: GraphState): Promise<Partial<GraphState>> {
  const routed = await routeBranch.invoke(toIntakeState(state));
  return {
    action: routed.action,
    allowLlm: routed.allowLlm,
    priority: routed.priority,
    matchedRule: routed.matchedRule,
    queue: routed.queue,
    detectedLocale: routed.detectedLocale,
  };
}

const workflow = new StateGraph({
  state: GraphStateSchema,
  input: GraphInputSchema,
  output: GraphOutputSchema,
})
  .addNode("normalize", async (state: GraphState) => {
    const message = resolveGraphMessage(state);
    const normalized = await normalizeStep.invoke(message);
    return {
      message,
      text: normalized.text,
      originalLength: normalized.originalLength,
    };
  })
  .addNode("redact_pii", async (state: GraphState) => {
    const redacted = await redactPiiStep.invoke(state.text);
    return {
      sanitizedText: redacted.sanitizedText,
      vaultMap: redacted.vaultMap,
      redactionsCount: redacted.redactionsCount,
    };
  })
  .addNode("route_message", async () => ({}))
  .addNode("drop_node", applyRoute)
  .addNode("escalate_human_node", applyRoute)
  .addNode("billing_node", applyRoute)
  .addNode("general_support_node", applyRoute)
  .addNode("format_output", async (state: GraphState) => {
    const formatted = await formatOutputStep.invoke(toRoutedState(state));
    return {
      ...formatted,
      messages: [new AIMessage(summarizeAuditForChat(formatted))],
    };
  })
  .addEdge(START, "normalize")
  .addEdge("normalize", "redact_pii")
  .addEdge("redact_pii", "route_message")
  .addConditionalEdges("route_message", (state: GraphState) =>
    selectRouteNode(toIntakeState(state)),
  )
  .addEdge("drop_node", "format_output")
  .addEdge("escalate_human_node", "format_output")
  .addEdge("billing_node", "format_output")
  .addEdge("general_support_node", "format_output")
  .addEdge("format_output", END);

export const graph = workflow.compile();
