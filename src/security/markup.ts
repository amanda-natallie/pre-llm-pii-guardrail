const MAX_DECODE_PASSES = 2;
const MAX_ENTITY_LENGTH = 16;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const DANGEROUS_BLOCK_TAGS = [
  "script",
  "iframe",
  "object",
  "embed",
  "svg",
  "style",
  "link",
  "meta",
  "math",
  "form",
] as const;

function decodeNumericEntity(raw: string, hex: boolean): string {
  const value = Number.parseInt(raw, hex ? 16 : 10);
  if (!Number.isFinite(value) || value < 0 || value > 0x10ffff) {
    return "";
  }
  try {
    return String.fromCodePoint(value);
  } catch {
    return "";
  }
}

export function decodeHtmlEntities(text: string): string {
  let current = text;
  for (let pass = 0; pass < MAX_DECODE_PASSES; pass += 1) {
    const next = current.replace(
      /&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi,
      (match, body: string) => {
        if (body.length > MAX_ENTITY_LENGTH) {
          return match;
        }
        if (body[0] === "#") {
          const hex = body[1]?.toLowerCase() === "x";
          return decodeNumericEntity(hex ? body.slice(2) : body.slice(1), hex);
        }
        return NAMED_ENTITIES[body.toLowerCase()] ?? match;
      },
    );
    if (next === current) {
      break;
    }
    current = next;
  }
  return current;
}

function stripDangerousBlocks(text: string): string {
  let cleaned = text;
  for (const tag of DANGEROUS_BLOCK_TAGS) {
    const paired = new RegExp(
      `<${tag}\\b[^>]{0,500}>[\\s\\S]{0,10000}?<\\/${tag}\\s*>`,
      "gi",
    );
    const unclosed = new RegExp(`<${tag}\\b[^>]{0,500}>[\\s\\S]{0,10000}$`, "gi");
    cleaned = cleaned.replace(paired, " ").replace(unclosed, " ");
  }
  return cleaned;
}

export function sanitizeMarkup(text: string): {
  text: string;
  stripped: boolean;
} {
  const decoded = decodeHtmlEntities(text);
  let cleaned = stripDangerousBlocks(decoded);
  cleaned = cleaned.replace(/<\/?[a-z][^>]{0,500}>/gi, " ");
  cleaned = cleaned.replace(/\son[a-z]{2,20}\s*=\s*("[^"]{0,500}"|'[^']{0,500}'|[^\s>]{1,500})/gi, " ");
  cleaned = cleaned.replace(/\b(?:javascript|vbscript)\s*:/gi, " ");
  cleaned = cleaned.replace(/\bdata\s*:\s*text\/html\b/gi, " ");
  cleaned = cleaned.replace(/[ \t]{2,}/g, " ").trim();

  return {
    text: cleaned,
    stripped: cleaned !== text.trim() || decoded !== text,
  };
}

export function containsDangerousMarkup(text: string): boolean {
  const decoded = decodeHtmlEntities(text).toLowerCase();
  return (
    /<\s*(script|iframe|object|embed|svg|style|link|meta)\b/.test(decoded) ||
    /\son[a-z]{2,20}\s*=/.test(decoded) ||
    /\b(?:javascript|vbscript)\s*:/.test(decoded) ||
    /\bdata\s*:\s*text\/html\b/.test(decoded)
  );
}
