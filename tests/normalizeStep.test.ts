import { describe, expect, it } from "vitest";
import { normalizeStep } from "../src/core/steps/normalizeStep.ts";

describe("normalizeStep", () => {
  it("trims leading and trailing whitespace", async () => {
    const result = await normalizeStep.invoke("  hello world  ");

    expect(result.text).toBe("hello world");
  });

  it("collapses repeated spaces and tabs to a single space", async () => {
    const result = await normalizeStep.invoke("hello \t  world");

    expect(result.text).toBe("hello world");
  });

  it("collapses three or more consecutive newlines to two", async () => {
    const result = await normalizeStep.invoke("line1\n\n\n\nline2");

    expect(result.text).toBe("line1\n\nline2");
  });

  it("preserves already-normal content", async () => {
    const input = "Pedido confirmado.\n\nObrigado.";
    const result = await normalizeStep.invoke(input);

    expect(result.text).toBe(input);
  });

  it("records originalLength from the raw input before any transform", async () => {
    const input = "  hello   world  ";
    const result = await normalizeStep.invoke(input);

    expect(result.originalLength).toBe(input.length);
    expect(result.originalLength).not.toBe(result.text.length);
  });
});
