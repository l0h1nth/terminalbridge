import fs from "node:fs";
import path from "node:path";
import { TerminalBridgeError } from "./errors.js";
import type { ApprovalMode } from "./types.js";

export type AccessMode = "ask" | "auto" | "full";

const approvalModes: Record<AccessMode, ApprovalMode> = {
  ask: "always",
  auto: "smart",
  full: "off",
};

const accessModes: Record<ApprovalMode, AccessMode> = {
  always: "ask",
  smart: "auto",
  off: "full",
};

interface StoredAccessMode {
  accessMode: AccessMode;
  updatedAt: string;
}

export class AccessModeStore {
  private readonly filePath: string;

  public constructor(stateDirectory: string) {
    fs.mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
    this.filePath = path.join(stateDirectory, "access-mode.json");
  }

  public current(fallback: ApprovalMode): { accessMode: AccessMode; approvalMode: ApprovalMode; source: "stored" | "config" } {
    if (!fs.existsSync(this.filePath)) {
      return { accessMode: accessModes[fallback], approvalMode: fallback, source: "config" };
    }
    try {
      const stored = JSON.parse(fs.readFileSync(this.filePath, "utf8")) as Partial<StoredAccessMode>;
      if (stored.accessMode !== "ask" && stored.accessMode !== "auto" && stored.accessMode !== "full") {
        throw new Error("invalid accessMode");
      }
      return { accessMode: stored.accessMode, approvalMode: approvalModes[stored.accessMode], source: "stored" };
    } catch (error) {
      throw new TerminalBridgeError(`Cannot read access mode: ${String(error)}`, "INVALID_STATE");
    }
  }

  public set(accessMode: AccessMode): StoredAccessMode {
    const value: StoredAccessMode = { accessMode, updatedAt: new Date().toISOString() };
    const temporary = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(temporary, this.filePath);
    return value;
  }
}
