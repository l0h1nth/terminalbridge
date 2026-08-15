import fs from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { createTerminalMcpServer } from "../src/mcp-server.js";
import { temporaryWorkspace, testConfig } from "./helpers.js";

const cleanup: string[] = [];
afterEach(() => {
  for (const target of cleanup.splice(0)) fs.rmSync(target, { recursive: true, force: true });
});

describe("MCP server", () => {
  it("advertises focused tools and returns structured system info", async () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createTerminalMcpServer(testConfig(root));
    const client = new Client({ name: "test-client", version: "1.0.0" });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    const tools = await client.listTools();
    expect(tools.tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["get_system_info", "list_directory", "read_text_file", "write_text_file", "run_command"]),
    );
    const response = await client.callTool({ name: "get_system_info", arguments: {} });
    expect(response.structuredContent).toMatchObject({
      platform: process.platform,
      approvalMode: "smart",
      accessMode: "auto",
      hostLevelPrograms: false,
      roots: [root],
    });
    const writeResponse = await client.callTool({
      name: "write_text_file",
      arguments: { path: "new.txt", content: "hello", overwrite: false, createDirectories: false },
    });
    expect(writeResponse.structuredContent).toMatchObject({ status: "approval_required", risk: "write" });
    await client.close();
    await server.close();
  });
});
