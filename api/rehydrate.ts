import { corsPreflight } from "../src/http/cors.ts";
import { handleRehydrate } from "../src/http/handlers.ts";

export async function POST(request: Request): Promise<Response> {
  return handleRehydrate(request);
}

export function OPTIONS(): Response {
  return corsPreflight();
}
