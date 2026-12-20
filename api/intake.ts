import { corsPreflight } from "../src/http/cors.ts";
import { handleIntake } from "../src/http/handlers.ts";

export async function POST(request: Request): Promise<Response> {
  return handleIntake(request);
}

export function OPTIONS(): Response {
  return corsPreflight();
}
