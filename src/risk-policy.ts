import fs from "node:fs";
import path from "node:path";
import { TerminalBridgeError } from "./errors.js";
import type { CommandRequest, RiskAssessment, TerminalConfig } from "./types.js";

const dangerousPrograms = new Set([
  "dd",
  "doas",
  "fdisk",
  "halt",
  "mkfs",
  "mount",
  "parted",
  "poweroff",
  "reboot",
  "shutdown",
  "su",
  "sudo",
  "umount",
]);

const readOnlyPrograms = new Set([
  "cat",
  "dir",
  "file",
  "grep",
  "head",
  "ls",
  "pwd",
  "rg",
  "stat",
  "tail",
  "type",
  "wc",
  "where",
  "which",
  "whoami",
]);

const readOnlyGitSubcommands = new Set([
  "diff",
  "grep",
  "log",
  "ls-files",
  "rev-parse",
  "show",
  "status",
]);

function executableName(program: string): string {
  return path.basename(program).replace(/\.exe$/i, "").toLowerCase();
}

function isTrustedSystemExecutable(program: string): boolean {
  if (!path.isAbsolute(program)) return false;
  let real: string;
  try {
    real = fs.realpathSync(program);
  } catch {
    return false;
  }
  if (process.platform === "win32") {
    const systemRoot = process.env.SystemRoot;
    return systemRoot ? real.toLowerCase().startsWith(`${path.resolve(systemRoot).toLowerCase()}${path.sep}`) : false;
  }
  return ["/bin", "/usr/bin", "/sbin", "/usr/sbin", "/usr/local/bin"].some((directory) => {
    let trusted = directory;
    try {
      trusted = fs.realpathSync(directory);
    } catch {
      // A missing optional system directory cannot contain the executable.
    }
    return path.dirname(real) === trusted;
  });
}

export class RiskPolicy {
  public constructor(
    private readonly config: Pick<TerminalConfig, "allowedPrograms" | "deniedPrograms" | "allowDangerous">,
  ) {}

  public assess(request: CommandRequest, fullAccess = false): RiskAssessment {
    const executable = executableName(request.program);
    if (!executable || request.program.includes("\0")) {
      throw new TerminalBridgeError("Invalid program name", "INVALID_PROGRAM");
    }
    const denied = new Set(this.config.deniedPrograms.map(executableName));
    if (denied.has(executable)) {
      throw new TerminalBridgeError(`${executable} is denied by configuration`, "PROGRAM_DENIED");
    }
    if (this.config.allowedPrograms.length > 0) {
      const allowed = new Set(this.config.allowedPrograms.map(executableName));
      if (!allowed.has(executable)) {
        throw new TerminalBridgeError(`${executable} is not in allowedPrograms`, "PROGRAM_NOT_ALLOWED");
      }
    }

    if (dangerousPrograms.has(executable) || executable.startsWith("mkfs.")) {
      if (!this.config.allowDangerous && !fullAccess) {
        throw new TerminalBridgeError(
          `${executable} is blocked. Set allowDangerous only if you understand the host-level risk.`,
          "DANGEROUS_PROGRAM_BLOCKED",
        );
      }
      return { level: "dangerous", reason: `${executable} can modify the host outside the workspace` };
    }

    if (executable === "rm" || executable === "rmdir" || executable === "del") {
      return { level: "dangerous", reason: "The command deletes files" };
    }
    if (executable === "git" && request.args[0] === "reset" && request.args.includes("--hard")) {
      return { level: "dangerous", reason: "git reset --hard discards working-tree changes" };
    }
    if (executable === "git" && request.args[0] === "clean") {
      return { level: "dangerous", reason: "git clean deletes untracked files" };
    }
    if (executable === "rg" && (request.args.some((argument) => argument === "--pre" || argument.startsWith("--pre=")) || process.env.RIPGREP_CONFIG_PATH)) {
      return { level: "write", reason: "rg preprocessor configuration can execute another program" };
    }
    if (readOnlyPrograms.has(executable) && isTrustedSystemExecutable(request.program)) {
      return { level: "read", reason: `${executable} is classified as a read-only inspection command` };
    }
    if (executable === "git" && isTrustedSystemExecutable(request.program) && readOnlyGitSubcommands.has(request.args[0] ?? "")) {
      return { level: "read", reason: `git ${request.args[0] ?? ""} is classified as read-only` };
    }
    return { level: "write", reason: `${executable} may modify files or external state` };
  }
}
