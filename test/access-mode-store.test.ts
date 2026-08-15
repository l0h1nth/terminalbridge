import fs from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { AccessModeStore } from "../src/access-mode-store.js";
import { temporaryWorkspace } from "./helpers.js";

const cleanup: string[] = [];
afterEach(() => {
  for (const target of cleanup.splice(0)) fs.rmSync(target, { recursive: true, force: true });
});

describe("AccessModeStore", () => {
  it("uses the configured fallback until a mode is stored", () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const store = new AccessModeStore(root);
    expect(store.current("smart")).toMatchObject({ accessMode: "auto", approvalMode: "smart", source: "config" });
  });

  it("switches among all three access modes", () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const store = new AccessModeStore(root);
    store.set("ask");
    expect(store.current("smart").approvalMode).toBe("always");
    store.set("auto");
    expect(store.current("smart").approvalMode).toBe("smart");
    store.set("full");
    expect(store.current("smart").approvalMode).toBe("off");
  });
});
