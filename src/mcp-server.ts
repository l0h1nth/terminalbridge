import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod/v4";
import { errorMessage, TerminalBridgeError } from "./errors.js";
import { TerminalService } from "./service.js";
import type { TerminalConfig } from "./types.js";
import { VERSION } from "./version.js";

function result(payload: object) {
  const structuredContent = { ...payload } as Record<string, unknown>;
  return {
    content: [{ type: "text" as const, text: JSON.stringify(structuredContent, null, 2) }],
    structuredContent,
  };
}

function failure(error: unknown) {
  const payload = {
    error: errorMessage(error),
    code: error instanceof TerminalBridgeError ? error.code : "INTERNAL_ERROR",
    ...(error instanceof TerminalBridgeError && error.details ? { details: error.details } : {}),
  };
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError: true,
  };
}

export function createTerminalMcpServer(config: TerminalConfig): McpServer {
  const service = new TerminalService(config);
  const server = new McpServer(
    { name: "terminalbridge", version: VERSION },
    {
      instructions:
        "Operate only within the configured workspace roots. Prefer the focused read and write tools over run_command. Commands are executed without a shell, so pass each argument separately and never add shell quoting. Read actions can run immediately; write or destructive actions may return an approval ID that the user must approve locally before the exact action is retried.",
      capabilities: { logging: {} },
    },
  );

  server.registerTool(
    "get_system_info",
    {
      title: "Get terminal environment",
      description: "Inspect the local OS, runtime, allowed workspace roots, and active approval mode.",
      inputSchema: {},
      outputSchema: {
        platform: z.string(),
        architecture: z.string(),
        osRelease: z.string(),
        nodeVersion: z.string(),
        localTime: z.string(),
        roots: z.array(z.string()),
        approvalMode: z.string(),
        accessMode: z.string(),
        hostLevelPrograms: z.boolean(),
        shellExecution: z.boolean(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    () => {
      try {
        return result(service.systemInfo());
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "list_directory",
    {
      title: "List a directory",
      description: "List up to 500 immediate entries in a directory inside the configured workspace roots.",
      inputSchema: { path: z.string().optional().describe("Absolute path inside a root, or a path relative to the first root") },
      outputSchema: {
        path: z.string(),
        entries: z.array(
          z.object({
            name: z.string(),
            path: z.string(),
            type: z.enum(["file", "directory", "symlink", "other"]),
            size: z.number().optional(),
          }),
        ),
        truncated: z.boolean(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    ({ path }) => {
      try {
        return result(service.listDirectory(path));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "read_text_file",
    {
      title: "Read a text file",
      description: "Read at most 2,000 lines from a UTF-8 text file inside the configured workspace roots.",
      inputSchema: {
        path: z.string(),
        startLine: z.number().int().min(1).optional(),
        endLine: z.number().int().min(1).optional(),
      },
      outputSchema: {
        path: z.string(),
        content: z.string(),
        startLine: z.number(),
        endLine: z.number(),
        totalLines: z.number(),
        truncated: z.boolean(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    ({ path, startLine, endLine }) => {
      try {
        return result(service.readTextFile(path, startLine, endLine));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "write_text_file",
    {
      title: "Write a text file",
      description: "Create or replace one UTF-8 text file inside the configured workspace roots. Requires approval by default.",
      inputSchema: {
        path: z.string(),
        content: z.string(),
        overwrite: z.boolean().default(false),
        createDirectories: z.boolean().default(false),
        approvalId: z.string().optional(),
      },
      outputSchema: {
        status: z.enum(["approval_required", "written"]),
        approvalId: z.string().optional(),
        summary: z.string().optional(),
        risk: z.enum(["read", "write", "dangerous"]).optional(),
        expiresAt: z.string().optional(),
        nextStep: z.string().optional(),
        path: z.string().optional(),
        bytes: z.number().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    (input) => {
      try {
        return result(service.writeTextFile(input));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "run_command",
    {
      title: "Run a terminal program",
      description:
        "Run one executable directly, without a shell, inside a configured workspace root. Pass arguments as an array. Mutating commands require local approval by default.",
      inputSchema: {
        program: z.string().min(1).max(512),
        args: z.array(z.string().max(32_768)).max(256).default([]),
        cwd: z.string().optional(),
        timeoutMs: z.number().int().min(100).max(config.timeoutMs).optional(),
        approvalId: z.string().optional(),
      },
      outputSchema: {
        status: z.enum(["approval_required", "completed"]),
        approvalId: z.string().optional(),
        summary: z.string().optional(),
        risk: z.enum(["read", "write", "dangerous"]).optional(),
        expiresAt: z.string().optional(),
        nextStep: z.string().optional(),
        command: z.array(z.string()).optional(),
        cwd: z.string().optional(),
        exitCode: z.number().int().nullable().optional(),
        signal: z.string().nullable().optional(),
        stdout: z.string().optional(),
        stderr: z.string().optional(),
        durationMs: z.number().optional(),
        timedOut: z.boolean().optional(),
        truncated: z.boolean().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async (input) => {
      try {
        return result(await service.execute(input));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "get_pending_approvals",
    {
      title: "Get pending terminal approvals",
      description: "List unexpired actions waiting for the user to approve locally.",
      inputSchema: {},
      outputSchema: {
        approvals: z.array(
          z.object({
            id: z.string(),
            fingerprint: z.string(),
            summary: z.string(),
            risk: z.enum(["read", "write", "dangerous"]),
            status: z.enum(["pending", "approved", "denied", "consumed"]),
            createdAt: z.string(),
            expiresAt: z.string(),
            decidedAt: z.string().optional(),
          }),
        ),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    () => result({ approvals: service.approvals.list() }),
  );

  return server;
}
