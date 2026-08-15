import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AccessModeStore } from "../src/access-mode-store.js";
import { setupWorkspace } from "../src/setup.js";
import { temporaryWorkspace } from "./helpers.js";

const cleanup: string[] = [];
afterEach(() => {
  for (const target of cleanup.splice(0)) fs.rmSync(target, { recursive: true, force: true });
});

describe("setupWorkspace", () => {
  it("creates a workspace config and selects an access mode", () => {
    const root = temporaryWorkspace();
    const stateDirectory = temporaryWorkspace();
    cleanup.push(root, stateDirectory);

    const result = setupWorkspace({ root, stateDirectory, accessMode: "full" });

    expect(result).toMatchObject({ root: fs.realpathSync(root), accessMode: "full", configCreated: true });
    expect(JSON.parse(fs.readFileSync(path.join(root, ".terminalbridge.json"), "utf8"))).toMatchObject({
      roots: ["."],
      approvalMode: "smart",
    });
    expect(new AccessModeStore(stateDirectory).current("smart").accessMode).toBe("full");
  });

  it("keeps an existing configuration unless force is used", () => {
    const root = temporaryWorkspace();
    const stateDirectory = temporaryWorkspace();
    cleanup.push(root, stateDirectory);
    const configPath = path.join(root, ".terminalbridge.json");
    fs.writeFileSync(configPath, '{"roots":["custom"]}\n');

    const result = setupWorkspace({ root, stateDirectory, accessMode: "auto" });

    expect(result.configCreated).toBe(false);
    expect(fs.readFileSync(configPath, "utf8")).toBe('{"roots":["custom"]}\n');
  });
});
