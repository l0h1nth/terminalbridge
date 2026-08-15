import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ApprovalStore } from "./approval-store.js";
import { AccessModeStore } from "./access-mode-store.js";
import { AuditLogger } from "./audit.js";
import { resolveExecutable, runCommand } from "./command-runner.js";
import { TerminalBridgeError } from "./errors.js";
import { PathPolicy } from "./path-policy.js";
import { RiskPolicy } from "./risk-policy.js";
import type { CommandRequest, CommandResult, RiskLevel, TerminalConfig } from "./types.js";
import { formatCommand, stableFingerprint } from "./utils.js";

export interface ApprovalRequired {
  status: "approval_required";
  approvalId: string;
  summary: string;
  risk: RiskLevel;
  expiresAt: string;
  nextStep: string;
}

export interface DirectoryEntry {
  name: string;
  path: string;
  type: "file" | "directory" | "symlink" | "other";
  size?: number;
}

export class TerminalService {
  public readonly paths: PathPolicy;
  public readonly approvals: ApprovalStore;
  public readonly access: AccessModeStore;
  private readonly risk: RiskPolicy;
  private readonly audit: AuditLogger;

  public constructor(public readonly config: TerminalConfig) {
    this.paths = new PathPolicy(config);
    this.risk = new RiskPolicy(config);
    this.approvals = new ApprovalStore(config.stateDirectory);
    this.access = new AccessModeStore(config.stateDirectory);
    this.audit = new AuditLogger(config.stateDirectory, config.audit);
  }

  public systemInfo(): Record<string, unknown> {
    const access = this.access.current(this.config.approvalMode);
    return {
      platform: process.platform,
      architecture: process.arch,
      osRelease: os.release(),
      nodeVersion: process.version,
      localTime: new Date().toISOString(),
      roots: this.config.roots,
      approvalMode: access.approvalMode,
      accessMode: access.accessMode,
      hostLevelPrograms: this.config.allowDangerous || access.accessMode === "full",
      shellExecution: false,
    };
  }

  public listDirectory(input?: string): { path: string; entries: DirectoryEntry[]; truncated: boolean } {
    const directory = this.paths.resolveDirectory(input);
    const all = fs.readdirSync(directory, { withFileTypes: true });
    const truncated = all.length > 500;
    const entries = all.slice(0, 500).map((entry): DirectoryEntry => {
      const entryPath = path.join(directory, entry.name);
      const type = entry.isFile()
        ? "file"
        : entry.isDirectory()
          ? "directory"
          : entry.isSymbolicLink()
            ? "symlink"
            : "other";
      const result: DirectoryEntry = { name: entry.name, path: entryPath, type };
      if (entry.isFile()) result.size = fs.statSync(entryPath).size;
      return result;
    });
    return { path: directory, entries, truncated };
  }

  public readTextFile(input: string, startLine = 1, endLine?: number): Record<string, unknown> {
    const file = this.paths.resolveReadableFile(input);
    const stat = fs.statSync(file);
    if (stat.size > this.config.maxFileBytes) {
      throw new TerminalBridgeError(
        `File is ${stat.size} bytes; maxFileBytes is ${this.config.maxFileBytes}`,
        "FILE_TOO_LARGE",
      );
    }
    const raw = fs.readFileSync(file);
    if (raw.includes(0)) throw new TerminalBridgeError("Binary files are not supported", "BINARY_FILE");
    const lines = raw.toString("utf8").split(/\r?\n/);
    const from = Math.max(1, startLine);
    const to = Math.min(lines.length, endLine ?? lines.length, from + 1999);
    return {
      path: file,
      content: lines.slice(from - 1, to).join("\n"),
      startLine: from,
      endLine: to,
      totalLines: lines.length,
      truncated: to < lines.length,
    };
  }

  public writeTextFile(input: {
    path: string;
    content: string;
    overwrite: boolean;
    createDirectories: boolean;
    approvalId?: string;
  }): Record<string, unknown> | ApprovalRequired {
    if (Buffer.byteLength(input.content) > this.config.maxFileBytes) {
      throw new TerminalBridgeError(`Content exceeds maxFileBytes (${this.config.maxFileBytes})`, "FILE_TOO_LARGE");
    }
    const parentInput = path.dirname(input.path);
    const fingerprint = stableFingerprint({
      action: "write_text_file",
      path: path.resolve(this.config.roots[0] ?? process.cwd(), input.path),
      contentHash: stableFingerprint(input.content),
      overwrite: input.overwrite,
      createDirectories: input.createDirectories,
    });
    const summary = `Write ${Buffer.byteLength(input.content)} bytes to ${input.path}`;
    const approval = this.authorize(fingerprint, summary, "write", input.approvalId);
    if (approval) return approval;

    if (input.createDirectories) {
      this.paths.ensureDirectory(parentInput);
    }
    const file = this.paths.resolveWritableFile(input.path);
    if (fs.existsSync(file) && !input.overwrite) {
      throw new TerminalBridgeError("File already exists; set overwrite to true", "FILE_EXISTS");
    }
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, input.content, { flag: "wx" });
    fs.renameSync(temporary, file);
    this.audit.write({ event: "write_text_file", outcome: "completed", details: { path: file, bytes: Buffer.byteLength(input.content) } });
    return { status: "written", path: file, bytes: Buffer.byteLength(input.content) };
  }

  public async execute(request: CommandRequest): Promise<CommandResult | ApprovalRequired> {
    if (request.args.length > 256 || request.args.some((argument) => argument.includes("\0"))) {
      throw new TerminalBridgeError("Invalid command arguments", "INVALID_ARGUMENTS");
    }
    const cwd = this.paths.resolveDirectory(request.cwd);
    const executable = resolveExecutable(request.program);
    const resolvedRequest = { ...request, program: executable };
    const access = this.access.current(this.config.approvalMode);
    const assessment = this.risk.assess(resolvedRequest, access.accessMode === "full");
    const fingerprint = stableFingerprint({
      action: "run_command",
      program: executable,
      args: request.args,
      cwd,
      timeoutMs: request.timeoutMs ?? this.config.timeoutMs,
    });
    const summary = formatCommand(request.program, request.args);
    const approval = this.authorize(fingerprint, summary, assessment.level, request.approvalId);
    if (approval) return approval;

    const commandMetadata = { program: executable, argumentCount: request.args.length, cwd, risk: assessment.level };
    this.audit.write({ event: "run_command", outcome: "allowed", details: commandMetadata });
    try {
      const result = await runCommand(resolvedRequest, cwd, this.config);
      this.audit.write({
        event: "run_command",
        outcome: "completed",
        details: { ...commandMetadata, exitCode: result.exitCode, durationMs: result.durationMs, timedOut: result.timedOut },
      });
      return result;
    } catch (error) {
      this.audit.write({ event: "run_command", outcome: "failed", details: { ...commandMetadata, error: String(error) } });
      throw error;
    }
  }

  private authorize(
    fingerprint: string,
    summary: string,
    risk: RiskLevel,
    approvalId?: string,
  ): ApprovalRequired | undefined {
    const approvalMode = this.access.current(this.config.approvalMode).approvalMode;
    const required = approvalMode === "always" || (approvalMode === "smart" && risk !== "read");
    if (!required) return undefined;
    if (approvalId) {
      this.approvals.consume(approvalId, fingerprint);
      return undefined;
    }
    const record = this.approvals.request(fingerprint, summary, risk);
    this.audit.write({ event: "approval", outcome: "blocked", details: { id: record.id, risk } });
    return {
      status: "approval_required",
      approvalId: record.id,
      summary,
      risk,
      expiresAt: record.expiresAt,
      nextStep: `Review locally, then run: terminalbridge approve ${record.id}`,
    };
  }
}
