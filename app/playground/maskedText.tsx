import {
  PLACEHOLDER_EXACT,
  PLACEHOLDER_SPLIT,
} from "../../src/core/placeholders.ts";

export function MaskedText({ text }: { text: string }) {
  const parts = text.split(PLACEHOLDER_SPLIT);

  return (
    <p className="masked-text">
      {parts.map((part, index) =>
        PLACEHOLDER_EXACT.test(part) ? (
          <span className="token-pill" key={`${part}-${index}`}>
            {part}
          </span>
        ) : (
          <span key={`text-${index}`}>{part}</span>
        ),
      )}
    </p>
  );
}
