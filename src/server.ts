import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { corsPreflight } from "./http/cors.ts";
import {
  handleHealth,
  handleIntake,
  handleRehydrate,
} from "./http/handlers.ts";

const publicDir = fileURLToPath(new URL("../public", import.meta.url));

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

export type GuardrailServer = {
  port: number;
  close: () => Promise<void>;
};

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

async function toWebRequest(request: IncomingMessage): Promise<Request> {
  const host = request.headers.host ?? "127.0.0.1";
  const url = `http://${host}${request.url ?? "/"}`;
  const method = request.method ?? "GET";
  const body =
    method === "GET" || method === "HEAD" ? undefined : await readBody(request);

  return new Request(url, {
    method,
    headers: request.headers as HeadersInit,
    ...(body === undefined ? {} : { body: new Uint8Array(body) }),
  });
}

async function sendWebResponse(
  response: ServerResponse,
  webResponse: Response,
): Promise<void> {
  response.statusCode = webResponse.status;
  webResponse.headers.forEach((value, key) => {
    response.setHeader(key, value);
  });
  const buffer = Buffer.from(await webResponse.arrayBuffer());
  response.end(buffer);
}

async function serveStatic(
  pathname: string,
  response: ServerResponse,
): Promise<boolean> {
  const relativePath = pathname === "/" ? "/index.html" : pathname;
  const resolved = normalize(join(publicDir, relativePath));
  if (!resolved.startsWith(publicDir)) {
    return false;
  }

  try {
    const file = await readFile(resolved);
    response.statusCode = 200;
    response.setHeader(
      "Content-Type",
      contentTypes[extname(resolved)] ?? "application/octet-stream",
    );
    response.end(file);
    return true;
  } catch {
    return false;
  }
}

async function route(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  const method = request.method ?? "GET";

  if (method === "OPTIONS" && url.pathname.startsWith("/api/")) {
    await sendWebResponse(response, corsPreflight());
    return;
  }

  if (url.pathname === "/api/health" && method === "GET") {
    await sendWebResponse(response, handleHealth());
    return;
  }

  if (url.pathname === "/api/intake" && method === "POST") {
    await sendWebResponse(response, await handleIntake(await toWebRequest(request)));
    return;
  }

  if (url.pathname === "/api/rehydrate" && method === "POST") {
    await sendWebResponse(
      response,
      await handleRehydrate(await toWebRequest(request)),
    );
    return;
  }

  if (method === "GET" && (await serveStatic(url.pathname, response))) {
    return;
  }

  response.statusCode = 404;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(JSON.stringify({ error: "Not found" }));
}

export async function startServer(port = 3000): Promise<GuardrailServer> {
  const server = createHttpServer((request, response) => {
    void route(request, response);
  });

  await new Promise<void>((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve());
  });

  const address = server.address();
  const boundPort =
    typeof address === "object" && address !== null ? address.port : port;

  return {
    port: boundPort,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      }),
  };
}

const isDirectRun = process.argv[1] === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const port = Number(process.env.PORT ?? 3000);
  const started = await startServer(port);
  console.log(`Playground running at http://127.0.0.1:${started.port}`);
}
