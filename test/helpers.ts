import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TerminalConfig } from "../src/types.js";

export function temporaryWorkspace(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "terminalbridge-test-"));
}

export function testConfig(root: string, overrides: Partial<TerminalConfig> = {}): TerminalConfig {
  return {
    roots: [fs.realpathSync(root)],
    approvalMode: "smart",
    allowedPrograms: [],
    deniedPrograms: [],
    timeoutMs: 2000,
    maxOutputBytes: 10_000,
    maxFileBytes: 10_000,
    audit: true,
    allowDangerous: false,
    stateDirectory: path.join(root, ".state"),
    ...overrides,
  };
}
