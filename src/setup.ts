import fs from "node:fs";
import path from "node:path";
import { AccessModeStore, type AccessMode } from "./access-mode-store.js";
import { TerminalBridgeError } from "./errors.js";

export interface SetupOptions {
  root: string;
  accessMode: AccessMode;
  force?: boolean;
  stateDirectory: string;
}

export interface SetupResult {
  root: string;
  accessMode: AccessMode;
  configPath: string;
  configCreated: boolean;
  schemaPath: string;
  schemaCreated: boolean;
}

const defaultConfig = {
  $schema: "./config.schema.json",
  roots: ["."],
  approvalMode: "smart",
  allowedPrograms: [],
  deniedPrograms: [],
  timeoutMs: 30_000,
  maxOutputBytes: 200_000,
  maxFileBytes: 1_000_000,
  audit: true,
  allowDangerous: false,
};

export function setupWorkspace(options: SetupOptions): SetupResult {
  const requestedRoot = path.resolve(options.root);
  if (!fs.existsSync(requestedRoot) || !fs.statSync(requestedRoot).isDirectory()) {
    throw new TerminalBridgeError(`Workspace is not an existing directory: ${requestedRoot}`, "INVALID_ROOT");
  }
  const root = fs.realpathSync(requestedRoot);
  const configPath = path.join(root, ".terminalbridge.json");
  const schemaPath = path.join(root, "config.schema.json");

  let configCreated = false;
  if (!fs.existsSync(configPath) || options.force) {
    fs.writeFileSync(configPath, `${JSON.stringify(defaultConfig, null, 2)}\n`, {
      flag: options.force ? "w" : "wx",
    });
    configCreated = true;
  }

  let schemaCreated = false;
  if (!fs.existsSync(schemaPath) || options.force) {
    fs.copyFileSync(path.join(import.meta.dirname, "..", "config.schema.json"), schemaPath);
    schemaCreated = true;
  }

  new AccessModeStore(options.stateDirectory).set(options.accessMode);
  return {
    root,
    accessMode: options.accessMode,
    configPath,
    configCreated,
    schemaPath,
    schemaCreated,
  };
}
