import fs from "node:fs";
import path from "node:path";
import type { AuditEvent } from "./types.js";

export class AuditLogger {
  private readonly filePath: string;

  public constructor(
    stateDirectory: string,
    private readonly enabled: boolean,
  ) {
    this.filePath = path.join(stateDirectory, "audit.jsonl");
  }

  public write(event: Omit<AuditEvent, "timestamp">): void {
    if (!this.enabled) return;
    fs.appendFileSync(this.filePath, `${JSON.stringify({ timestamp: new Date().toISOString(), ...event })}\n`, {
      mode: 0o600,
    });
  }
}
