import { InputValidationError } from "../core/errors.ts";
import { normalizeUnicode, stripInvisibleChars } from "./unicode.ts";

export const MAX_INPUT_LENGTH = 10_000;

const DANGEROUS_CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizeInput(text: string): string {
  const normalized = normalizeUnicode(text).replace(DANGEROUS_CONTROL_CHARS, "");
  return stripInvisibleChars(normalized).text;
}

export function inspectInputHygiene(text: string): {
  text: string;
  invisibleCharsStripped: boolean;
} {
  const normalized = normalizeUnicode(text).replace(DANGEROUS_CONTROL_CHARS, "");
  const invisibles = stripInvisibleChars(normalized);
  return {
    text: invisibles.text,
    invisibleCharsStripped:
      invisibles.stripped || normalized !== text.normalize("NFKC"),
  };
}

export function assertSafeInputLength(text: string): void {
  if (text.length > MAX_INPUT_LENGTH) {
    throw new InputValidationError(
      `message exceeds ${MAX_INPUT_LENGTH} characters`,
    );
  }
}
