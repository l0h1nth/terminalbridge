import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { TerminalBridgeError } from "./errors.js";
import type { CommandRequest, CommandResult, TerminalConfig } from "./types.js";
import { clamp } from "./utils.js";

function appendBounded(parts: Buffer[], chunk: Buffer, state: { bytes: number }, limit: number): boolean {
  const remaining = limit - state.bytes;
  if (remaining <= 0) return true;
  parts.push(chunk.subarray(0, remaining));
  state.bytes += Math.min(chunk.length, remaining);
  return chunk.length > remaining;
}

export async function runCommand(
  request: CommandRequest,
  cwd: string,
  config: Pick<TerminalConfig, "timeoutMs" | "maxOutputBytes">,
): Promise<CommandResult> {
  const timeoutMs = clamp(request.timeoutMs ?? config.timeoutMs, 100, config.timeoutMs);
  const started = Date.now();
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  const size = { bytes: 0 };
  let truncated = false;
  let timedOut = false;

  return await new Promise<CommandResult>((resolve, reject) => {
    const child = spawn(request.program, request.args, {
      cwd,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 1000).unref();
    }, timeoutMs);
    timer.unref();
    child.stdout.on("data", (chunk: Buffer) => {
      truncated = appendBounded(stdout, chunk, size, config.maxOutputBytes) || truncated;
    });
    child.stderr.on("data", (chunk: Buffer) => {
      truncated = appendBounded(stderr, chunk, size, config.maxOutputBytes) || truncated;
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("close", (exitCode, signal) => {
      clearTimeout(timer);
      resolve({
        status: "completed",
        command: [request.program, ...request.args],
        cwd,
        exitCode,
        signal,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
        durationMs: Date.now() - started,
        timedOut,
        truncated,
      });
    });
  });
}

export function resolveExecutable(program: string, environment: NodeJS.ProcessEnv = process.env): string {
  if (!program || program.includes("\0")) throw new TerminalBridgeError("Invalid program name", "INVALID_PROGRAM");
  const hasSeparator = program.includes("/") || program.includes("\\");
  const extensions = process.platform === "win32"
    ? (environment.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
    : [""];
  const candidates: string[] = [];
  if (path.isAbsolute(program) || hasSeparator) {
    const base = path.resolve(program);
    candidates.push(base);
    if (process.platform === "win32" && path.extname(base) === "") {
      candidates.push(...extensions.map((extension) => `${base}${extension.toLowerCase()}`));
    }
  } else {
    for (const directory of (environment.PATH ?? "").split(path.delimiter).filter(Boolean)) {
      for (const extension of extensions) candidates.push(path.join(directory, `${program}${extension}`));
    }
  }
  for (const candidate of candidates) {
    try {
      const real = fs.realpathSync(candidate);
      if (!fs.statSync(real).isFile()) continue;
      if (process.platform !== "win32") fs.accessSync(real, fs.constants.X_OK);
      return real;
    } catch {
      // Try the next PATH entry.
    }
  }
  throw new TerminalBridgeError(`Executable not found: ${program}`, "PROGRAM_NOT_FOUND");
}
