import fs from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { ApprovalStore } from "../src/approval-store.js";
import { temporaryWorkspace } from "./helpers.js";

const cleanup: string[] = [];
afterEach(() => {
  for (const target of cleanup.splice(0)) fs.rmSync(target, { recursive: true, force: true });
});

describe("ApprovalStore", () => {
  it("creates, approves, and consumes a single-use approval", () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const store = new ApprovalStore(root);
    const record = store.request("fingerprint", "write a file", "write");
    store.decide(record.id, "approved");
    expect(store.consume(record.id, "fingerprint").status).toBe("consumed");
    expect(() => store.consume(record.id, "fingerprint")).toThrow(/consumed/);
  });

  it("rejects an approval for a different action", () => {
    const root = temporaryWorkspace();
    cleanup.push(root);
    const store = new ApprovalStore(root);
    const record = store.request("one", "first", "write");
    store.decide(record.id, "approved");
    expect(() => store.consume(record.id, "two")).toThrow(/does not match/);
  });
});
