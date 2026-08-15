import http from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createTerminalMcpServer } from "./mcp-server.js";
import type { TerminalConfig } from "./types.js";
import { VERSION } from "./version.js";

export async function serveStdio(config: TerminalConfig): Promise<void> {
  const server = createTerminalMcpServer(config);
  await server.connect(new StdioServerTransport());
}

export interface HttpOptions {
  host: string;
  port: number;
  token?: string;
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(`${JSON.stringify(body)}\n`);
}

async function parseJsonBody(req: http.IncomingMessage, limit: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    bytes += buffer.length;
    if (bytes > limit) throw new Error("REQUEST_TOO_LARGE");
    chunks.push(buffer);
  }
  if (chunks.length === 0) return undefined;
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

export async function serveHttp(config: TerminalConfig, options: HttpOptions): Promise<http.Server> {
  const handleRequest = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("x-frame-options", "DENY");
    if (options.token && req.headers.authorization !== `Bearer ${options.token}`) {
      json(res, 401, { error: "Unauthorized" });
      return;
    }
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    if (url.pathname === "/healthz") {
      json(res, 200, { status: "ok", name: "terminalbridge", version: VERSION });
      return;
    }
    if (url.pathname === "/") {
      json(res, 200, { name: "terminalbridge", mcp: "/mcp", health: "/healthz" });
      return;
    }
    if (url.pathname !== "/mcp") {
      json(res, 404, { error: "Not found" });
      return;
    }
    const contentLength = Number(req.headers["content-length"] ?? 0);
    if (contentLength > 1_048_576) {
      json(res, 413, { error: "Request body exceeds 1 MiB" });
      return;
    }
    const mcp = createTerminalMcpServer(config);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    try {
      const body = req.method === "POST" ? await parseJsonBody(req, 1_048_576) : undefined;
      await mcp.connect(transport);
      await transport.handleRequest(req, res, body);
      res.once("close", () => {
        void transport.close();
        void mcp.close();
      });
    } catch (error) {
      if (error instanceof Error && error.message === "REQUEST_TOO_LARGE" && !res.headersSent) {
        json(res, 413, { error: "Request body exceeds 1 MiB" });
        return;
      }
      if (error instanceof SyntaxError && !res.headersSent) {
        json(res, 400, { error: "Invalid JSON request body" });
        return;
      }
      process.stderr.write(`[terminalbridge] HTTP request failed: ${String(error)}\n`);
      if (!res.headersSent) json(res, 500, { error: "Internal server error" });
    }
  };
  const server = http.createServer((req, res) => {
    void handleRequest(req, res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host, resolve);
  });
  return server;
}
