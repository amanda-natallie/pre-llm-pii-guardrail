import { intakePipeline } from "../src/core/intakePipeline.ts";
import { rehydrate } from "../src/core/rehydrate.ts";

const messages = [
  {
    label: "noise",
    text: "oi",
  },
  {
    label: "fraud+PII",
    text: "Clonaram meu cartao. CPF 529.982.247-25, email ana@loja.com",
  },
  {
    label: "billing+PII",
    text: "Preciso da segunda via do boleto. CPF 390.533.447-05, telefone (11) 98765-4321",
  },
  {
    label: "general",
    text: "Quero alterar o horario de entrega do pedido",
  },
] as const;

for (const message of messages) {
  const result = await intakePipeline.invoke(message.text);
  const placeholders = Object.keys(result.localVault.vaultMap);
  const simulatedResponse =
    result.llmPayload === null
      ? placeholders.length > 0
        ? `Registro local protegido: ${placeholders.join(", ")}`
        : `Mensagem descartada: ${message.text}`
      : `Resposta simulada para ${result.llmPayload.queue}: ${result.llmPayload.sanitizedText}`;

  console.log(`\n=== ${message.label} ===`);
  console.log(`input: ${message.text}`);
  console.log(JSON.stringify(result, null, 2));
  console.log(`simulated: ${simulatedResponse}`);
  console.log(
    `rehydrated: ${rehydrate(simulatedResponse, result.localVault.vaultMap)}`,
  );
}
