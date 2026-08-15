import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TerminalService, type ApprovalRequired } from "../src/service.js";
import { temporaryWorkspace, testConfig } from "./helpers.js";

const cleanup: string[] = [];
afterEach(() => {
  for (const target of cleanup.splice(0)) fs.rmSync(target, { recursive: true, force: true });
});

describe("TerminalService", () => {
  it("requires an exact approval before writing", () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const service = new TerminalService(testConfig(root));
    const input = { path: "notes/hello.txt", content: "hello", overwrite: false, createDirectories: true };
    const pending = service.writeTextFile(input) as ApprovalRequired;
    expect(pending.status).toBe("approval_required");
    service.approvals.decide(pending.approvalId, "approved");
    const result = service.writeTextFile({ ...input, approvalId: pending.approvalId });
    expect(result).toMatchObject({ status: "written", bytes: 5 });
    expect(fs.readFileSync(path.join(root, "notes/hello.txt"), "utf8")).toBe("hello");
  });

  it("runs classified read-only commands without approval", async () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const service = new TerminalService(testConfig(root));
    const result = await service.execute({ program: "pwd", args: [] });
    expect(result).toMatchObject({ exitCode: 0, cwd: fs.realpathSync(root) });
  });

  it("applies a full-access switch without recreating the service", () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const service = new TerminalService(testConfig(root));
    const input = { path: "full.txt", content: "allowed", overwrite: false, createDirectories: false };
    expect(service.writeTextFile(input)).toMatchObject({ status: "approval_required" });
    service.access.set("full");
    expect(service.writeTextFile(input)).toMatchObject({ status: "written" });
  });
});
