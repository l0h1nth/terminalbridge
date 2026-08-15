import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TerminalBridgeError } from "./errors.js";
import type { ApprovalMode, TerminalConfig } from "./types.js";

interface FileConfig {
  roots?: unknown;
  approvalMode?: unknown;
  allowedPrograms?: unknown;
  deniedPrograms?: unknown;
  timeoutMs?: unknown;
  maxOutputBytes?: unknown;
  maxFileBytes?: unknown;
  audit?: unknown;
  allowDangerous?: unknown;
}

export interface ConfigOverrides {
  configPath?: string;
  roots?: string[];
  approvalMode?: ApprovalMode;
  allowedPrograms?: string[];
  deniedPrograms?: string[];
  timeoutMs?: number;
  maxOutputBytes?: number;
  maxFileBytes?: number;
  audit?: boolean;
  allowDangerous?: boolean;
  stateDirectory?: string;
}

const defaults = {
  approvalMode: "smart" as const,
  timeoutMs: 30_000,
  maxOutputBytes: 200_000,
  maxFileBytes: 1_000_000,
  audit: true,
};

function readConfig(configPath: string | undefined): { value: FileConfig; directory: string } {
  const resolved = path.resolve(configPath ?? ".terminalbridge.json");
  if (!fs.existsSync(resolved)) {
    if (configPath) throw new TerminalBridgeError(`Configuration file not found: ${resolved}`, "CONFIG_NOT_FOUND");
    return { value: {}, directory: process.cwd() };
  }
  try {
    return { value: JSON.parse(fs.readFileSync(resolved, "utf8")) as FileConfig, directory: path.dirname(resolved) };
  } catch (error) {
    throw new TerminalBridgeError(`Cannot parse ${resolved}: ${String(error)}`, "INVALID_CONFIG");
  }
}

function stringArray(value: unknown, name: string, fallback: string[]): string[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.length === 0)) {
    throw new TerminalBridgeError(`${name} must be an array of non-empty strings`, "INVALID_CONFIG");
  }
  return value as string[];
}

function boundedInteger(value: unknown, name: string, fallback: number, min: number, max: number): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
    throw new TerminalBridgeError(`${name} must be an integer between ${min} and ${max}`, "INVALID_CONFIG");
  }
  return value as number;
}

function approvalMode(value: unknown): ApprovalMode {
  if (value === undefined) return defaults.approvalMode;
  if (value !== "smart" && value !== "always" && value !== "off") {
    throw new TerminalBridgeError("approvalMode must be smart, always, or off", "INVALID_CONFIG");
  }
  return value;
}

export function loadConfig(overrides: ConfigOverrides = {}): TerminalConfig {
  const file = readConfig(overrides.configPath);
  const roots = stringArray(overrides.roots ?? file.value.roots, "roots", [file.directory]).map((root) =>
    path.resolve(file.directory, root),
  );
  for (const root of roots) {
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
      throw new TerminalBridgeError(`Root is not an existing directory: ${root}`, "INVALID_ROOT");
    }
  }

  const mode = overrides.approvalMode ?? approvalMode(file.value.approvalMode);
  return {
    roots: [...new Set(roots.map((root) => fs.realpathSync(root)))],
    approvalMode: mode,
    allowedPrograms: stringArray(overrides.allowedPrograms ?? file.value.allowedPrograms, "allowedPrograms", []),
    deniedPrograms: stringArray(overrides.deniedPrograms ?? file.value.deniedPrograms, "deniedPrograms", []),
    timeoutMs: boundedInteger(overrides.timeoutMs ?? file.value.timeoutMs, "timeoutMs", defaults.timeoutMs, 100, 300_000),
    maxOutputBytes: boundedInteger(
      overrides.maxOutputBytes ?? file.value.maxOutputBytes,
      "maxOutputBytes",
      defaults.maxOutputBytes,
      1024,
      5_000_000,
    ),
    maxFileBytes: boundedInteger(
      overrides.maxFileBytes ?? file.value.maxFileBytes,
      "maxFileBytes",
      defaults.maxFileBytes,
      1024,
      10_000_000,
    ),
    audit: overrides.audit ?? (typeof file.value.audit === "boolean" ? file.value.audit : defaults.audit),
    allowDangerous:
      overrides.allowDangerous ??
      (typeof file.value.allowDangerous === "boolean" ? file.value.allowDangerous : false),
    stateDirectory: path.resolve(
      overrides.stateDirectory ??
        process.env.TERMINALBRIDGE_STATE_DIR ??
        path.join(os.homedir(), ".terminalbridge"),
    ),
  };
}
