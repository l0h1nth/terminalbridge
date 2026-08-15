import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PathPolicy } from "../src/path-policy.js";
import { temporaryWorkspace } from "./helpers.js";

const cleanup: string[] = [];
afterEach(() => {
  for (const target of cleanup.splice(0)) fs.rmSync(target, { recursive: true, force: true });
});

describe("PathPolicy", () => {
  it("resolves files inside a root", () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    fs.writeFileSync(path.join(root, "hello.txt"), "hello");
    const policy = new PathPolicy({ roots: [fs.realpathSync(root)] });
    expect(policy.resolveReadableFile("hello.txt")).toBe(path.join(root, "hello.txt"));
  });

  it("blocks parent traversal", () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const policy = new PathPolicy({ roots: [fs.realpathSync(root)] });
    expect(() => policy.resolveDirectory("..")).toThrow(/outside/);
  });

  it.skipIf(process.platform === "win32")("blocks symlinks that escape a root", () => {
    const root = temporaryWorkspace();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "terminalbridge-outside-"));
    cleanup.push(root, outside);
    fs.writeFileSync(path.join(outside, "secret.txt"), "secret");
    fs.symlinkSync(outside, path.join(root, "escape"));
    const policy = new PathPolicy({ roots: [fs.realpathSync(root)] });
    expect(() => policy.resolveReadableFile("escape/secret.txt")).toThrow(/outside/);
  });

  it.skipIf(process.platform === "win32")("does not create through an escaping symlink", () => {
    const root = temporaryWorkspace();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "terminalbridge-outside-"));
    cleanup.push(root, outside);
    fs.symlinkSync(outside, path.join(root, "escape"));
    const policy = new PathPolicy({ roots: [fs.realpathSync(root)] });
    expect(() => policy.ensureDirectory("escape/new")).toThrow(/outside/);
    expect(fs.existsSync(path.join(outside, "new"))).toBe(false);
  });
});
