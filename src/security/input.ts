import { InputValidationError } from "../core/errors.ts";

export const MAX_INPUT_LENGTH = 10_000;

const DANGEROUS_CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizeInput(text: string): string {
  return text.replace(DANGEROUS_CONTROL_CHARS, "");
}

export function assertSafeInputLength(text: string): void {
  if (text.length > MAX_INPUT_LENGTH) {
    throw new InputValidationError(
      `message exceeds ${MAX_INPUT_LENGTH} characters`,
    );
  }
}
