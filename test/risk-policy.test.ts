import { describe, expect, it } from "vitest";
import { resolveExecutable } from "../src/command-runner.js";
import { RiskPolicy } from "../src/risk-policy.js";

const base = { allowedPrograms: [] as string[], deniedPrograms: [] as string[], allowDangerous: false };

describe("RiskPolicy", () => {
  it("classifies inspection commands as read-only", () => {
    const policy = new RiskPolicy(base);
    expect(policy.assess({ program: resolveExecutable("git"), args: ["status"] }).level).toBe("read");
    expect(policy.assess({ program: resolveExecutable(process.platform === "win32" ? "where" : "ls"), args: [] }).level).toBe("read");
    expect(policy.assess({ program: resolveExecutable("whoami"), args: [] }).level).toBe("read");
  });

  it("classifies unknown programs as write-capable", () => {
    const policy = new RiskPolicy(base);
    expect(policy.assess({ program: "npm", args: ["install"] }).level).toBe("write");
  });

  it("does not trust a spoofed executable name", () => {
    const policy = new RiskPolicy(base);
    expect(policy.assess({ program: "/tmp/ls", args: [] }).level).toBe("write");
    expect(policy.assess({ program: resolveExecutable("find"), args: [".", "-delete"] }).level).toBe("write");
  });

  it("blocks host-level programs by default", () => {
    const policy = new RiskPolicy(base);
    expect(() => policy.assess({ program: "sudo", args: ["true"] })).toThrow(/blocked/);
  });

  it("permits host-level programs in full access", () => {
    const policy = new RiskPolicy(base);
    expect(policy.assess({ program: "sudo", args: ["true"] }, true).level).toBe("dangerous");
  });

  it("enforces an executable allowlist", () => {
    const policy = new RiskPolicy({ ...base, allowedPrograms: ["git"] });
    expect(() => policy.assess({ program: "node", args: ["--version"] })).toThrow(/allowedPrograms/);
  });
});
