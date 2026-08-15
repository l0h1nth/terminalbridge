#!/usr/bin/env node
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { Command, Option } from "commander";
import { ApprovalStore } from "./approval-store.js";
import { AccessModeStore, type AccessMode } from "./access-mode-store.js";
import { loadConfig } from "./config.js";
import { errorMessage } from "./errors.js";
import { setupWorkspace } from "./setup.js";
import { serveHttp, serveStdio } from "./transports.js";
import type { ApprovalMode } from "./types.js";
import { VERSION } from "./version.js";

const cli = new Command()
  .name("terminalbridge")
  .description("Local-first terminal plugin for ChatGPT, Codex, and MCP clients")
  .version(VERSION)
  .showHelpAfterError();

interface CommonOptions {
  config?: string;
  root?: string[];
  approvalMode?: ApprovalMode;
  allowedProgram?: string[];
  deniedProgram?: string[];
  timeout?: number;
  maxOutput?: number;
  maxFile?: number;
  audit?: boolean;
  allowDangerous?: boolean;
  stateDir?: string;
}

function addCommonOptions(command: Command): Command {
  return command
    .option("-c, --config <path>", "path to a JSON configuration file")
    .option("-r, --root <path...>", "workspace root(s); defaults to the current directory")
    .addOption(new Option("--approval-mode <mode>", "approval policy").choices(["smart", "always", "off"]))
    .option("--allowed-program <name...>", "restrict execution to these executable names")
    .option("--denied-program <name...>", "deny these executable names")
    .option("--timeout <ms>", "maximum command runtime", Number)
    .option("--max-output <bytes>", "maximum combined stdout and stderr", Number)
    .option("--max-file <bytes>", "maximum text file size", Number)
    .option("--no-audit", "disable the local JSONL audit log")
    .option("--allow-dangerous", "allow host-level programs such as sudo (still requires approval)")
    .option("--state-dir <path>", "approval and audit state directory");
}

function configFromOptions(options: CommonOptions) {
  return loadConfig({
    ...(options.config ? { configPath: options.config } : {}),
    ...(options.root ? { roots: options.root } : {}),
    ...(options.approvalMode ? { approvalMode: options.approvalMode } : {}),
    ...(options.allowedProgram ? { allowedPrograms: options.allowedProgram } : {}),
    ...(options.deniedProgram ? { deniedPrograms: options.deniedProgram } : {}),
    ...(options.timeout !== undefined ? { timeoutMs: options.timeout } : {}),
    ...(options.maxOutput !== undefined ? { maxOutputBytes: options.maxOutput } : {}),
    ...(options.maxFile !== undefined ? { maxFileBytes: options.maxFile } : {}),
    ...(options.audit !== undefined ? { audit: options.audit } : {}),
    ...(options.allowDangerous !== undefined ? { allowDangerous: options.allowDangerous } : {}),
    ...(options.stateDir ? { stateDirectory: options.stateDir } : {}),
  });
}

addCommonOptions(
  cli
    .command("serve", { isDefault: true })
    .description("start the MCP server")
    .addOption(new Option("-t, --transport <transport>", "MCP transport").choices(["stdio", "http"]).default("stdio"))
    .option("--host <host>", "HTTP bind address", "127.0.0.1")
    .option("--port <port>", "HTTP port", (value) => Number.parseInt(value, 10), 5004)
    .option("--token <token>", "HTTP bearer token; can also use TERMINALBRIDGE_TOKEN"),
).action(async (options: CommonOptions & { transport: "stdio" | "http"; host: string; port: number; token?: string }) => {
  const config = configFromOptions(options);
  if (config.approvalMode === "off") {
    process.stderr.write("[terminalbridge] WARNING: approvals are disabled. Commands can modify local and external state.\n");
  }
  if (options.transport === "stdio") {
    await serveStdio(config);
    return;
  }
  const token = options.token ?? process.env.TERMINALBRIDGE_TOKEN;
  if (!net.isIP(options.host) || (options.host !== "127.0.0.1" && options.host !== "::1")) {
    if (!token) throw new Error("A bearer token is required when HTTP is not bound to a loopback IP");
  }
  const server = await serveHttp(config, {
    host: options.host,
    port: options.port,
    ...(token ? { token } : {}),
  });
  process.stderr.write(`[terminalbridge] MCP endpoint: http://${options.host}:${options.port}/mcp\n`);
  process.stderr.write(`[terminalbridge] Roots: ${config.roots.join(", ")}\n`);
  const shutdown = () => server.close(() => process.exit(0));
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
});

cli
  .command("init")
  .description("create a project configuration in the current directory")
  .option("--force", "replace an existing configuration")
  .action((options: { force?: boolean }) => {
    const target = path.resolve(".terminalbridge.json");
    if (fs.existsSync(target) && !options.force) throw new Error(`${target} already exists; use --force to replace it`);
    const value = {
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
    fs.writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`, { flag: options.force ? "w" : "wx" });
    const schemaTarget = path.resolve("config.schema.json");
    if (!fs.existsSync(schemaTarget) || options.force) {
      fs.copyFileSync(path.join(import.meta.dirname, "..", "config.schema.json"), schemaTarget);
    }
    process.stdout.write(`Created ${target} and ${schemaTarget}\n`);
  });

addCommonOptions(cli.command("doctor").description("validate configuration and print the effective safety policy")).action(
  (options: CommonOptions) => {
    const config = configFromOptions(options);
    const access = new AccessModeStore(config.stateDirectory).current(config.approvalMode);
    process.stdout.write(
      `${JSON.stringify(
        {
          ok: true,
          node: process.version,
          platform: process.platform,
          roots: config.roots,
          approvalMode: access.approvalMode,
          accessMode: access.accessMode,
          accessModeSource: access.source,
          allowDangerous: config.allowDangerous || access.accessMode === "full",
          audit: config.audit,
          stateDirectory: config.stateDirectory,
        },
        null,
        2,
      )}\n`,
    );
  },
);

function approvalStore(options: { stateDir?: string }): ApprovalStore {
  return new ApprovalStore(loadConfig(options.stateDir ? { stateDirectory: options.stateDir } : {}).stateDirectory);
}

cli
  .command("setup")
  .description("configure a workspace and choose ask, auto, or full access")
  .option("-r, --root <path>", "workspace to expose", process.cwd())
  .addOption(new Option("-a, --access <mode>", "access mode").choices(["ask", "auto", "full"]).default("auto"))
  .option("--state-dir <path>", "approval and audit state directory")
  .option("--force", "replace an existing project configuration")
  .action((options: { root: string; access: AccessMode; stateDir?: string; force?: boolean }) => {
    const stateDirectory = loadConfig({
      roots: [options.root],
      ...(options.stateDir ? { stateDirectory: options.stateDir } : {}),
    }).stateDirectory;
    const result = setupWorkspace({
      root: options.root,
      accessMode: options.access,
      stateDirectory,
      ...(options.force ? { force: true } : {}),
    });
    const configStatus = result.configCreated ? "created" : "kept existing";
    process.stdout.write(
      [
        "TerminalBridge is ready.",
        `Workspace: ${result.root}`,
        `Access: ${result.accessMode}`,
        `Config: ${result.configPath} (${configStatus})`,
        "",
        "Start a local MCP server:",
        `  terminalbridge serve --root ${JSON.stringify(result.root)}`,
        "",
        "Change access at any time:",
        "  terminalbridge access ask|auto|full",
      ].join("\n") + "\n",
    );
  });

cli
  .command("approvals")
  .description("list actions waiting for local approval")
  .option("--state-dir <path>")
  .action((options: { stateDir?: string }) => {
    process.stdout.write(`${JSON.stringify(approvalStore(options).list(), null, 2)}\n`);
  });

for (const decision of ["approve", "deny"] as const) {
  cli
    .command(`${decision} <id>`)
    .description(`${decision} one exact pending action`)
    .option("--state-dir <path>")
    .action((id: string, options: { stateDir?: string }) => {
      const record = approvalStore(options).decide(id, decision === "approve" ? "approved" : "denied");
      process.stdout.write(`${decision === "approve" ? "Approved" : "Denied"}: ${record.summary}\n`);
    });
}

cli
  .command("access [mode]")
  .description("show or change local approval behavior: ask, auto, or full")
  .addOption(new Option("--mode <mode>", "access mode").choices(["ask", "auto", "full"]))
  .option("--state-dir <path>")
  .action((positionalMode: AccessMode | undefined, options: { mode?: AccessMode; stateDir?: string }) => {
    const config = loadConfig(options.stateDir ? { stateDirectory: options.stateDir } : {});
    const store = new AccessModeStore(config.stateDirectory);
    const selected = options.mode ?? positionalMode;
    if (!selected) {
      process.stdout.write(`${JSON.stringify(store.current(config.approvalMode), null, 2)}\n`);
      return;
    }
    if (selected !== "ask" && selected !== "auto" && selected !== "full") {
      throw new Error("Access mode must be ask, auto, or full");
    }
    const value = store.set(selected);
    const warning =
      selected === "full" ? " Full access disables server-side approvals and the built-in host-program block." : "";
    process.stdout.write(`Access mode set to ${value.accessMode}.${warning}\n`);
  });

cli.parseAsync().catch((error: unknown) => {
  process.stderr.write(`[terminalbridge] ${errorMessage(error)}\n`);
  process.exitCode = 1;
});
