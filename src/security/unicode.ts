const INVISIBLE_CHARS =
  /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF\uFFF9-\uFFFB]/g;

const UNICODE_TAGS = /[\u{E0000}-\u{E007F}]/gu;

export function stripInvisibleChars(text: string): {
  text: string;
  stripped: boolean;
} {
  const withoutBmp = text.replace(INVISIBLE_CHARS, "");
  const cleaned = withoutBmp.replace(UNICODE_TAGS, "");
  return {
    text: cleaned,
    stripped: cleaned !== text,
  };
}

export function normalizeUnicode(text: string): string {
  return text.normalize("NFKC");
}
