import { foldText } from "./text.ts";
import type { DetectedLocale } from "./types.ts";

const GREETING_LOCALES: Readonly<Record<string, DetectedLocale>> = {
  oi: "pt",
  ola: "pt",
  teste: "pt",
  hi: "en",
  hello: "en",
  test: "en",
  hola: "es",
};

const PT_TERMS = [
  "preciso",
  "quero",
  "meu",
  "minha",
  "ajuda",
  "endereco",
  "entrega",
  "horario",
  "segunda",
  "via",
  "boleto",
  "fatura",
  "estorno",
  "cobranca",
  "pix",
  "fraude",
  "golpe",
  "clonaram",
  "invasao",
  "cartao",
  "aplicativo",
  "cadastro",
  "compra",
  "nao",
  "ola",
  "oi",
  "teste",
];

const EN_TERMS = [
  "please",
  "the",
  "this",
  "looks",
  "like",
  "account",
  "think",
  "stolen",
  "card",
  "used",
  "yesterday",
  "there",
  "unauthorized",
  "charge",
  "received",
  "phishing",
  "email",
  "send",
  "invoice",
  "again",
  "have",
  "billing",
  "question",
  "need",
  "refund",
  "order",
  "will",
  "open",
  "chargeback",
  "update",
  "delivery",
  "address",
  "because",
  "fraud",
  "scam",
  "hello",
  "test",
];

const ES_TERMS = [
  "creo",
  "una",
  "estafa",
  "clonaron",
  "tarjeta",
  "hubo",
  "robo",
  "necesito",
  "factura",
  "otra",
  "vez",
  "quiero",
  "reembolso",
  "ahora",
  "hola",
];

function collapseSpaces(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function tokenize(text: string): Set<string> {
  return new Set(text.split(/[^a-z0-9]+/).filter((token) => token.length > 0));
}

function scoreTerms(tokens: Set<string>, terms: readonly string[]): number {
  let score = 0;
  for (const term of terms) {
    if (tokens.has(term)) {
      score += 1;
    }
  }
  return score;
}

export function detectLocale(text: string): DetectedLocale {
  const folded = collapseSpaces(foldText(text));
  const greetingLocale = GREETING_LOCALES[folded];
  if (greetingLocale !== undefined) {
    return greetingLocale;
  }

  const tokens = tokenize(folded);
  const scores: Array<{
    locale: Exclude<DetectedLocale, "unknown">;
    score: number;
  }> = [
    { locale: "pt", score: scoreTerms(tokens, PT_TERMS) },
    { locale: "en", score: scoreTerms(tokens, EN_TERMS) },
    { locale: "es", score: scoreTerms(tokens, ES_TERMS) },
  ];

  scores.sort((left, right) => right.score - left.score);
  const best = scores[0];
  const second = scores[1];
  if (best === undefined || best.score === 0) {
    return "unknown";
  }
  if (second !== undefined && second.score === best.score) {
    return "unknown";
  }
  return best.locale;
}
