export type ApprovalMode = "smart" | "always" | "off";

export interface TerminalConfig {
  roots: string[];
  approvalMode: ApprovalMode;
  allowedPrograms: string[];
  deniedPrograms: string[];
  timeoutMs: number;
  maxOutputBytes: number;
  maxFileBytes: number;
  audit: boolean;
  allowDangerous: boolean;
  stateDirectory: string;
}

export interface CommandRequest {
  program: string;
  args: string[];
  cwd?: string;
  timeoutMs?: number;
  approvalId?: string;
}

export type RiskLevel = "read" | "write" | "dangerous";

export interface RiskAssessment {
  level: RiskLevel;
  reason: string;
}

export interface CommandResult {
  status: "completed";
  command: string[];
  cwd: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  truncated: boolean;
}

export interface ApprovalRecord {
  id: string;
  fingerprint: string;
  summary: string;
  risk: RiskLevel;
  status: "pending" | "approved" | "denied" | "consumed";
  createdAt: string;
  expiresAt: string;
  decidedAt?: string;
}

export interface AuditEvent {
  timestamp: string;
  event: string;
  outcome: "allowed" | "blocked" | "completed" | "failed";
  details: Record<string, unknown>;
}
