import fs from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { runCommand } from "../src/command-runner.js";
import { temporaryWorkspace } from "./helpers.js";

const cleanup: string[] = [];
afterEach(() => {
  for (const target of cleanup.splice(0)) fs.rmSync(target, { recursive: true, force: true });
});

describe("runCommand", () => {
  it("captures stdout without a shell", async () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const result = await runCommand(
      { program: process.execPath, args: ["-e", "process.stdout.write('hello')"] },
      root,
      { timeoutMs: 2000, maxOutputBytes: 1000 },
    );
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe("hello");
    expect(result.timedOut).toBe(false);
  });

  it("bounds output", async () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const result = await runCommand(
      { program: process.execPath, args: ["-e", "process.stdout.write('x'.repeat(5000))"] },
      root,
      { timeoutMs: 2000, maxOutputBytes: 100 },
    );
    expect(Buffer.byteLength(result.stdout)).toBe(100);
    expect(result.truncated).toBe(true);
  });

  it("terminates commands after the configured timeout", async () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const result = await runCommand(
      { program: process.execPath, args: ["-e", "setTimeout(() => {}, 5000)"] },
      root,
      { timeoutMs: 100, maxOutputBytes: 1000 },
    );
    expect(result.timedOut).toBe(true);
  });
});
