import { corsPreflight } from "../src/http/cors.ts";
import { handleHealth } from "../src/http/handlers.ts";

export function GET(): Response {
  return handleHealth();
}

export function OPTIONS(): Response {
  return corsPreflight();
}
