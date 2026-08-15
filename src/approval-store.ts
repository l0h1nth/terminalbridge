import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { TerminalBridgeError } from "./errors.js";
import type { ApprovalRecord, RiskLevel } from "./types.js";

const approvalLifetimeMs = 15 * 60 * 1000;

export class ApprovalStore {
  private readonly filePath: string;

  public constructor(stateDirectory: string) {
    fs.mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
    this.filePath = path.join(stateDirectory, "approvals.json");
  }

  public request(fingerprint: string, summary: string, risk: RiskLevel): ApprovalRecord {
    const records = this.readAll();
    const now = Date.now();
    const existing = records.find(
      (record) => record.fingerprint === fingerprint && record.status === "pending" && Date.parse(record.expiresAt) > now,
    );
    if (existing) return existing;
    const record: ApprovalRecord = {
      id: randomBytes(6).toString("hex"),
      fingerprint,
      summary,
      risk,
      status: "pending",
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + approvalLifetimeMs).toISOString(),
    };
    records.push(record);
    this.writeAll(records);
    return record;
  }

  public list(): ApprovalRecord[] {
    return this.readAll().filter((record) => record.status === "pending" && Date.parse(record.expiresAt) > Date.now());
  }

  public decide(id: string, status: "approved" | "denied"): ApprovalRecord {
    const records = this.readAll();
    const record = records.find((item) => item.id === id);
    if (!record) throw new TerminalBridgeError(`Unknown approval: ${id}`, "APPROVAL_NOT_FOUND");
    if (record.status !== "pending") {
      throw new TerminalBridgeError(`Approval ${id} is already ${record.status}`, "APPROVAL_ALREADY_DECIDED");
    }
    if (Date.parse(record.expiresAt) <= Date.now()) {
      throw new TerminalBridgeError(`Approval ${id} has expired`, "APPROVAL_EXPIRED");
    }
    record.status = status;
    record.decidedAt = new Date().toISOString();
    this.writeAll(records);
    return record;
  }

  public consume(id: string, fingerprint: string): ApprovalRecord {
    const records = this.readAll();
    const record = records.find((item) => item.id === id);
    if (!record) throw new TerminalBridgeError(`Unknown approval: ${id}`, "APPROVAL_NOT_FOUND");
    if (record.fingerprint !== fingerprint) {
      throw new TerminalBridgeError("Approval does not match this exact action", "APPROVAL_MISMATCH");
    }
    if (record.status !== "approved") {
      throw new TerminalBridgeError(`Approval ${id} is ${record.status}`, "APPROVAL_REQUIRED");
    }
    if (Date.parse(record.expiresAt) <= Date.now()) {
      throw new TerminalBridgeError(`Approval ${id} has expired`, "APPROVAL_EXPIRED");
    }
    record.status = "consumed";
    this.writeAll(records);
    return record;
  }

  private readAll(): ApprovalRecord[] {
    if (!fs.existsSync(this.filePath)) return [];
    try {
      return JSON.parse(fs.readFileSync(this.filePath, "utf8")) as ApprovalRecord[];
    } catch {
      throw new TerminalBridgeError(`Cannot read approval state: ${this.filePath}`, "INVALID_STATE");
    }
  }

  private writeAll(records: ApprovalRecord[]): void {
    const temporary = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(records.slice(-200), null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(temporary, this.filePath);
  }
}
