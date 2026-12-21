import { PLACEHOLDER_EXACT, PLACEHOLDER_PATTERN } from "./placeholders.ts";

export function neutralizeUserPlaceholders(text: string): {
  text: string;
  neutralized: boolean;
} {
  let neutralized = false;
  const next = text.replace(PLACEHOLDER_PATTERN, (placeholder) => {
    if (!PLACEHOLDER_EXACT.test(placeholder)) {
      return placeholder;
    }
    neutralized = true;
    return `(${placeholder.slice(1, -1)})`;
  });
  return { text: next, neutralized };
}
