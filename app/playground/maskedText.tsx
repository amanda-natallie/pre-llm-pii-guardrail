const PLACEHOLDER_PATTERN = /(\[(?:EMAIL|CPF|CNPJ|PHONE|SSN|CARD|IBAN)_\d+\])/g;
const PLACEHOLDER_EXACT = /^\[(?:EMAIL|CPF|CNPJ|PHONE|SSN|CARD|IBAN)_\d+\]$/;

export function MaskedText({ text }: { text: string }) {
  const parts = text.split(PLACEHOLDER_PATTERN);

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
