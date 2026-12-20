import {
  AIMessage,
  HumanMessage,
  type BaseMessage,
} from "@langchain/core/messages";
import {
  getInputTypeSchema,
  getOutputTypeSchema,
} from "@langchain/langgraph/zod/schema";
import { describe, expect, it } from "vitest";
import { graph, resolveGraphMessage } from "../src/graph/graph.ts";

function schemaProperties(schema: unknown): Record<string, unknown> {
  if (
    typeof schema === "object" &&
    schema !== null &&
    "properties" in schema &&
    typeof schema.properties === "object" &&
    schema.properties !== null
  ) {
    return schema.properties as Record<string, unknown>;
  }
  return {};
}

const PII = {
  cpf: "529.982.247-25",
  cnpj: "12.345.678/0001-95",
  email: "titular@empresa.com.br",
  phone: "(11) 98765-4321",
} as const;

describe("graph", () => {
  it("drops noise and returns a null llmPayload", async () => {
    const result = await graph.invoke({ message: "Olá" });

    expect(result).toMatchObject({
      llmPayload: null,
      localVault: { vaultMap: {} },
      audit: {
        action: "drop",
        allowLlm: false,
        matchedRule: "drop_noise",
      },
    });
  });

  it("escalates fraud, redacts PII into localVault, and blocks the LLM", async () => {
    const message = `Clonaram meu cartao. CPF ${PII.cpf}, email ${PII.email}`;
    const result = await graph.invoke({ message });

    expect(result).toMatchObject({
      llmPayload: null,
      localVault: {
        vaultMap: {
          "[EMAIL_1]": PII.email,
          "[CPF_1]": PII.cpf,
        },
      },
      audit: {
        action: "escalate_human",
        allowLlm: false,
        priority: "critical",
        redactionsCount: 2,
        matchedRule: "fraud_escalation",
      },
    });
  });

  it("routes billing messages to the billing queue", async () => {
    const result = await graph.invoke({
      message: "Quero a segunda via do BOLETO",
    });

    expect(result).toMatchObject({
      llmPayload: {
        sanitizedText: "Quero a segunda via do BOLETO",
        queue: "billing",
      },
      localVault: { vaultMap: {} },
      audit: {
        action: "allow_llm",
        allowLlm: true,
        priority: "normal",
        redactionsCount: 0,
        matchedRule: "route_billing",
      },
    });
  });

  it("falls back to general_support for a valid message without keywords", async () => {
    const result = await graph.invoke({
      message: "Quero alterar o horario de entrega",
    });

    expect(result).toMatchObject({
      llmPayload: {
        sanitizedText: "Quero alterar o horario de entrega",
        queue: "general_support",
      },
      localVault: { vaultMap: {} },
      audit: {
        action: "allow_llm",
        allowLlm: true,
        priority: "normal",
        redactionsCount: 0,
        matchedRule: "route_general",
        detectedLocale: "pt",
      },
    });
  });

  it("keeps raw PII out of JSON.stringify(llmPayload)", async () => {
    const message = [
      "Preciso da segunda via do boleto.",
      `CPF ${PII.cpf}`,
      `CNPJ ${PII.cnpj}`,
      `email ${PII.email}`,
      `telefone ${PII.phone}`,
    ].join(" ");

    const result = await graph.invoke({ message });
    const serializedPayload = JSON.stringify(result.llmPayload);

    expect(result.audit.matchedRule).toBe("route_billing");
    expect(result.llmPayload).not.toBeNull();
    expect(serializedPayload).not.toContain(PII.cpf);
    expect(serializedPayload).not.toContain(PII.cnpj);
    expect(serializedPayload).not.toContain(PII.email);
    expect(serializedPayload).not.toContain(PII.phone);
    expect(result.localVault.vaultMap).toEqual({
      "[CPF_1]": PII.cpf,
      "[CNPJ_1]": PII.cnpj,
      "[EMAIL_1]": PII.email,
      "[PHONE_1]": PII.phone,
    });
    expect(result.llmPayload).not.toHaveProperty("vaultMap");
  });

  it("accepts Studio Chat messages and returns a PII-safe AIMessage", async () => {
    const message = `Clonaram meu cartao. CPF ${PII.cpf}, email ${PII.email}`;
    const result = await graph.invoke({
      messages: [new HumanMessage(message)],
    });
    const aiMessage = [...result.messages]
      .reverse()
      .find((item) => item instanceof AIMessage || item.getType() === "ai");
    const content =
      typeof aiMessage?.content === "string"
        ? aiMessage.content
        : JSON.stringify(aiMessage?.content ?? "");

    expect(result.audit.action).toBe("escalate_human");
    expect(result.llmPayload).toBeNull();
    expect(aiMessage).toBeDefined();
    expect(content).toContain("action: escalate_human");
    expect(content).toContain("matchedRule: fraud_escalation");
    expect(content).toContain("priority: critical");
    expect(content).toContain("redactionsCount: 2");
    expect(content).toContain("detectedLocale: pt");
    expect(content).toContain("llmPayload: blocked");
    expect(content).not.toContain(PII.cpf);
    expect(content).not.toContain(PII.email);
    expect(JSON.stringify(aiMessage)).not.toContain(PII.cpf);
    expect(JSON.stringify(aiMessage)).not.toContain(PII.email);
  });

  it("summarizes sanitized llmPayload text for Chat mode without vault PII", async () => {
    const result = await graph.invoke({
      messages: [
        new HumanMessage(
          `Preciso da segunda via do boleto. CPF ${PII.cpf}`,
        ),
      ],
    });
    const aiMessage = result.messages.at(-1);
    const content =
      typeof aiMessage?.content === "string"
        ? aiMessage.content
        : JSON.stringify(aiMessage?.content ?? "");

    expect(result.llmPayload?.sanitizedText).toBe(
      "Preciso da segunda via do boleto. CPF [CPF_1]",
    );
    expect(content).toContain("CPF [CPF_1]");
    expect(content).not.toContain(PII.cpf);
    expect(content).not.toContain(JSON.stringify(result.localVault.vaultMap));
  });

  it("exposes Studio Chat input and output schemas with a messages channel", () => {
    const inputSchema = schemaProperties(getInputTypeSchema(graph));
    const outputSchema = schemaProperties(getOutputTypeSchema(graph));

    expect(inputSchema.message).toMatchObject({ type: "string" });
    expect(inputSchema.messages).toMatchObject({
      type: "array",
      langgraph_type: "messages",
    });
    expect(outputSchema.messages).toMatchObject({
      type: "array",
      langgraph_type: "messages",
    });
    expect(outputSchema).toHaveProperty("llmPayload");
    expect(outputSchema).toHaveProperty("audit");
  });

  it("accepts Studio serialized human messages and keeps chat history", async () => {
    const message = `Clonaram meu cartao. CPF ${PII.cpf}, email ${PII.email}`;
    const result = await graph.invoke({
      messages: [
        { type: "human", content: message },
      ] as unknown as BaseMessage[],
    });
    const roles = result.messages.map((item) =>
      item.getType?.() ?? (item as { type?: string }).type,
    );
    const aiMessage = result.messages.at(-1);
    const content =
      typeof aiMessage?.content === "string"
        ? aiMessage.content
        : JSON.stringify(aiMessage?.content ?? "");

    expect(roles).toEqual(["human", "ai"]);
    expect(result.audit.action).toBe("escalate_human");
    expect(result.llmPayload).toBeNull();
    expect(content).toContain("llmPayload: blocked");
    expect(content).not.toContain(PII.cpf);
    expect(content).not.toContain(PII.email);
    expect(JSON.stringify(result.llmPayload)).not.toContain(PII.cpf);
  });

  it("reads OpenAI-style Studio roles and leaves the { message } API intact", async () => {
    expect(
      resolveGraphMessage({
        messages: [{ role: "user", content: "Quero a segunda via do BOLETO" }],
      }),
    ).toBe("Quero a segunda via do BOLETO");

    const result = await graph.invoke({
      message: "Quero a segunda via do BOLETO",
    });

    expect(result.llmPayload).toEqual({
      sanitizedText: "Quero a segunda via do BOLETO",
      queue: "billing",
    });
    expect(result.messages.at(-1)?.content).toContain("matchedRule: route_billing");
  });
});
