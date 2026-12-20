import { describe, expect, it } from "vitest";
import { intakePipeline } from "../src/core/intakePipeline.ts";

describe("multilingual routing", () => {
  it.each([
    ["oi", "pt"],
    ["hi", "en"],
    ["hello", "en"],
    ["hola", "es"],
    ["test", "en"],
  ])("drops greeting %s and records locale %s", async (input, locale) => {
    const result = await intakePipeline.invoke(input);

    expect(result.llmPayload).toBeNull();
    expect(result.audit).toMatchObject({
      action: "drop",
      allowLlm: false,
      matchedRule: "drop_noise",
      detectedLocale: locale,
    });
  });

  it.each([
    ["fraud", "This looks like fraud on my account", "en"],
    ["scam", "I think this is a scam", "en"],
    ["stolen card", "My stolen card was used yesterday", "en"],
    ["unauthorized", "There was an unauthorized charge", "en"],
    ["phishing", "I received a phishing email", "en"],
    ["estafa", "Creo que es una estafa", "es"],
    ["clonaron", "Clonaron mi tarjeta", "es"],
    ["robo", "Hubo un robo en mi cuenta", "es"],
  ])("escalates %s with locale %s", async (_label, input, locale) => {
    const result = await intakePipeline.invoke(input);

    expect(result.llmPayload).toBeNull();
    expect(result.audit).toMatchObject({
      action: "escalate_human",
      allowLlm: false,
      priority: "critical",
      matchedRule: "fraud_escalation",
      detectedLocale: locale,
    });
  });

  it.each([
    ["invoice", "Please send the invoice again", "en"],
    ["billing", "I have a billing question", "en"],
    ["refund", "I need a refund for this order", "en"],
    ["chargeback", "I will open a chargeback", "en"],
    ["factura", "Necesito la factura otra vez", "es"],
    ["reembolso", "Quiero un reembolso ahora", "es"],
  ])("routes %s to billing with locale %s", async (_label, input, locale) => {
    const result = await intakePipeline.invoke(input);

    expect(result.audit).toMatchObject({
      action: "allow_llm",
      allowLlm: true,
      matchedRule: "route_billing",
      detectedLocale: locale,
    });
    expect(result.llmPayload?.queue).toBe("billing");
  });

  it("falls back to general_support and still records detectedLocale", async () => {
    const result = await intakePipeline.invoke(
      "Please update the delivery address",
    );

    expect(result.audit).toMatchObject({
      action: "allow_llm",
      matchedRule: "route_general",
      detectedLocale: "en",
    });
    expect(result.llmPayload?.queue).toBe("general_support");
  });

  it("lets fraud win over billing across languages", async () => {
    const result = await intakePipeline.invoke(
      "I need a refund because this is a scam",
    );

    expect(result.audit.matchedRule).toBe("fraud_escalation");
    expect(result.llmPayload).toBeNull();
  });
});
