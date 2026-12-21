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
} from "../core/schemas.ts";
import { roundLatencyMs } from "../core/latency.ts";
import { formatOutputStep } from "../core/steps/formatOutputStep.ts";
import { normalizeStep } from "../core/steps/normalizeStep.ts";
import { redactPiiStep } from "../core/steps/redactPiiStep.ts";
import {
  routeBranch,
  selectRouteNode,
} from "../core/steps/routeBranch.ts";
import type { IntakeResult, IntakeState, RoutedIntakeState } from "../core/types.ts";

// z.custom() cannot be emitted as JSON Schema. LangGraph Studio then drops
// input/output schemas and disables Chat (`render=interact`).
// Each field needs its own schema instance so withLangGraph metadata is not overwritten.
function studioMessagesSchema() {
  // Runtime stays a plain array so Studio can emit JSON Schema. The cast keeps
  // the previous z.custom<BaseMessage[]>() typing that withLangGraph expects.
  return z.array(z.any()) as unknown as ReturnType<
    typeof createMessagesCustomSchema
  >;
}

function createMessagesCustomSchema() {
  return z.custom<BaseMessage[]>();
}

const GraphInputSchema = z.object({
  message: z.string().optional(),
  messages: withLangGraph(studioMessagesSchema().optional(), {
    jsonSchemaExtra: { langgraph_type: "messages" },
  }),
});

const GraphStateSchema = z.object({
  message: z.string().default(""),
  messages: withLangGraph(studioMessagesSchema(), MessagesZodMeta),
  text: z.string().default(""),
  originalLength: z.number().int().nonnegative().default(0),
  sanitizedText: z.string().default(""),
  vaultMap: vaultMapSchema.default({}),
  redactionsCount: z.number().int().nonnegative().default(0),
  security: z
    .object({
      markupStripped: z.boolean(),
      invisibleCharsStripped: z.boolean(),
      placeholdersNeutralized: z.boolean(),
    })
    .default({
      markupStripped: false,
      invisibleCharsStripped: false,
      placeholdersNeutralized: false,
    }),
  action: intakeActionSchema.default("drop"),
  allowLlm: z.boolean().default(false),
  priority: intakePrioritySchema.default("low"),
  matchedRule: intakeRuleSchema.default("drop_noise"),
  detectedLocale: detectedLocaleSchema.default("unknown"),
  startedAtMs: z.number().nonnegative().default(0),
  latencyMs: z.number().nonnegative().default(0),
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
  messages: withLangGraph(studioMessagesSchema(), {
    jsonSchemaExtra: { langgraph_type: "messages" },
    default: (): BaseMessage[] => [],
  }),
});

export type GraphState = z.infer<typeof GraphStateSchema>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function messageContentToText(content: unknown): string {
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
      if (isRecord(part) && typeof part.text === "string") {
        return part.text;
      }
      return "";
    })
    .join("");
}

function readMessageContent(message: unknown): unknown {
  if (!isRecord(message)) {
    return "";
  }
  if ("content" in message) {
    return message.content;
  }
  if (isRecord(message.kwargs) && "content" in message.kwargs) {
    return message.kwargs.content;
  }
  return "";
}

function readMessageRole(message: unknown): string {
  if (message instanceof HumanMessage) {
    return "human";
  }
  if (!isRecord(message)) {
    return "";
  }

  const typed = message as {
    getType?: () => string;
    _getType?: () => string;
    type?: unknown;
    role?: unknown;
    id?: unknown;
  };

  if (typeof typed.getType === "function") {
    return typed.getType();
  }
  if (typeof typed._getType === "function") {
    return typed._getType();
  }
  if (typeof typed.type === "string" && typed.type !== "constructor") {
    return typed.type;
  }
  if (typeof typed.role === "string") {
    return typed.role;
  }
  if (Array.isArray(typed.id) && typed.id.at(-1) === "HumanMessage") {
    return "human";
  }
  return "";
}

function isHumanMessage(message: unknown): boolean {
  const role = readMessageRole(message).toLowerCase();
  return role === "human" || role === "user";
}

export function resolveGraphMessage(state: {
  message?: string;
  messages?: unknown[];
}): string {
  if (typeof state.message === "string" && state.message.length > 0) {
    return state.message;
  }

  const messages = state.messages ?? [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const candidate = messages[index];
    if (candidate !== undefined && isHumanMessage(candidate)) {
      return messageContentToText(readMessageContent(candidate));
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
    `latencyMs: ${result.latencyMs}`,
    payloadLine,
  ].join("\n");
}

function toIntakeState(state: GraphState): IntakeState {
  return {
    sanitizedText: state.sanitizedText,
    vaultMap: state.vaultMap,
    redactionsCount: state.redactionsCount,
    security: state.security,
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
    const startedAtMs = performance.now();
    const message = resolveGraphMessage(state);
    const normalized = await normalizeStep.invoke(message);
    return {
      message,
      text: normalized.text,
      originalLength: normalized.originalLength,
      security: normalized.security,
      startedAtMs,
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
  .addNode("block_injection_node", applyRoute)
  .addNode("escalate_human_node", applyRoute)
  .addNode("billing_node", applyRoute)
  .addNode("general_support_node", applyRoute)
  .addNode("format_output", async (state: GraphState) => {
    const formatted = await formatOutputStep.invoke(toRoutedState(state));
    const latencyMs = roundLatencyMs(performance.now() - state.startedAtMs);
    const withLatency = { ...formatted, latencyMs };
    return {
      ...withLatency,
      messages: [new AIMessage(summarizeAuditForChat(withLatency))],
    };
  })
  .addEdge(START, "normalize")
  .addEdge("normalize", "redact_pii")
  .addEdge("redact_pii", "route_message")
  .addConditionalEdges(
    "route_message",
    (state: GraphState) => selectRouteNode(toIntakeState(state)),
    {
      drop_node: "drop_node",
      block_injection_node: "block_injection_node",
      escalate_human_node: "escalate_human_node",
      billing_node: "billing_node",
      general_support_node: "general_support_node",
    },
  )
  .addEdge("drop_node", "format_output")
  .addEdge("block_injection_node", "format_output")
  .addEdge("escalate_human_node", "format_output")
  .addEdge("billing_node", "format_output")
  .addEdge("general_support_node", "format_output")
  .addEdge("format_output", END);

export const graph = workflow.compile();
