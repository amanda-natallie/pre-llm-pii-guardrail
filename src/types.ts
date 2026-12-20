export type NormalizeOutput = {
  text: string;
  originalLength: number;
};

export type VaultMap = Record<string, string>;

export type RedactPiiOutput = {
  sanitizedText: string;
  vaultMap: VaultMap;
  redactionsCount: number;
};
