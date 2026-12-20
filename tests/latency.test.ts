import { describe, expect, it } from "vitest";
import { intakePipeline } from "../src/core/intakePipeline.ts";
import { graph } from "../src/graph/graph.ts";

describe("guardrail latency", () => {
  it("returns a non-negative latencyMs from the pipeline", async () => {
    const result = await intakePipeline.invoke(
      "Preciso da segunda via do boleto",
    );

    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(result.latencyMs)).toBe(true);
  });

  it("returns latencyMs from the LangGraph path", async () => {
    const result = await graph.invoke({
      message: "Please update the delivery address",
    });

    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });
});
