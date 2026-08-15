# TerminalBridge

[![CI](https://github.com/Lohinth/terminalbridge/actions/workflows/ci.yml/badge.svg)](https://github.com/Lohinth/terminalbridge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933.svg)](https://nodejs.org/)

A local-first terminal plugin for ChatGPT and Codex, powered by the Model Context Protocol (MCP).

## Plugin vs. MCP

**TerminalBridge is the plugin. MCP is the protocol it uses to expose terminal and file tools.** ChatGPT shows TerminalBridge in the Plugins interface, while the local process implements an MCP server so the same tools can also work with Codex and other compatible clients.

## Why use it

- Connect ChatGPT Web to a private local workspace through OpenAI Secure MCP Tunnel.
- Choose `ask`, `auto`, or `full` access once and change it at any time.
- Run programs directly with argument arrays; commands do not pass through an implicit shell.
- Keep built-in file tools inside explicit workspace roots.
- Bound command time, output size, and file reads.
- Keep local approval and audit state on your machine.

> [!IMPORTANT]
> A workspace root constrains the built-in file tools and command working directories; it is not an operating-system sandbox. A permitted program may still access the network, environment variables, or paths outside the workspace. Use `full` only on a machine and with conversations you trust. Containers or an OS sandbox are recommended for stronger isolation.

## Install and set up

Node.js 20 or newer is required. Until the npm release is available, install directly from GitHub:

```bash
npm install --global github:Lohinth/terminalbridge
terminalbridge setup --root "/absolute/path/to/your/project" --access auto
```

That single setup command creates the workspace configuration, selects an access profile, and prints the next command. It is safe to run again: an existing configuration is kept unless `--force` is provided.

After the npm package is published, installation becomes:

```bash
npm install --global terminalbridge
```

### Choose access

| Mode | Behavior | Good for |
| --- | --- | --- |
| `ask` | Ask locally before every command or write | Maximum control |
| `auto` | Run reads immediately; ask for writes and risky actions | Everyday use; default |
| `full` | Run without server approvals or the built-in host-program block | A trusted, isolated environment |

Select a mode during setup or switch it live:

```bash
terminalbridge access ask
terminalbridge access auto
terminalbridge access full
terminalbridge access          # show the active mode
```

The choice is stored in `~/.terminalbridge/access-mode.json` and applies to the next action without restarting the server. ChatGPT or another MCP host may still apply its own confirmation policy.

## Connect ChatGPT Web

ChatGPT Web cannot open a process on your computer directly. OpenAI Secure MCP Tunnel makes an outbound private connection from your computer to ChatGPT.

1. Install and configure this server:

   ```bash
   npm install --global github:Lohinth/terminalbridge
   terminalbridge setup --root "/absolute/path/to/your/project" --access full
   ```

2. In the OpenAI Platform, create a tunnel and associate it with your ChatGPT workspace.

3. Point the tunnel at the server and start it:

   ```bash
   tunnel-client init \
     --sample sample_mcp_stdio_local \
     --profile terminalbridge-local \
     --tunnel-id "tunnel_REPLACE_ME" \
     --mcp-command '/usr/bin/env -u CONTROL_PLANE_API_KEY terminalbridge serve --root "/absolute/path/to/your/project"'

   tunnel-client doctor --profile terminalbridge-local --explain
   tunnel-client run --profile terminalbridge-local
   ```

4. In ChatGPT, open **Plugins → New Plugin → Tunnel**, choose `terminalbridge-local`, select **No Auth**, accept the custom MCP warning, and create it.

Keep the tunnel process running while using the plugin. The complete walkthrough, including runtime-key handling and troubleshooting, is in [docs/chatgpt-web-tunnel.md](docs/chatgpt-web-tunnel.md).

## Connect Codex or another stdio client

For Codex:

```bash
codex mcp add terminalbridge -- terminalbridge serve --root "/absolute/path/to/your/project"
codex mcp list
```

Restart the client after changing its MCP configuration. In Codex, use `/mcp` to inspect connected tools.

Equivalent `config.toml` entry:

```toml
[mcp_servers.terminalbridge]
command = "terminalbridge"
args = ["serve", "--root", "/absolute/path/to/your/project"]
startup_timeout_sec = 20
tool_timeout_sec = 60
default_tools_approval_mode = "writes"
```

Any compatible stdio MCP host can launch the same command:

```bash
terminalbridge serve --root "/absolute/path/to/your/project"
```

## MCP tools

| Tool | Purpose | Default in `auto` |
| --- | --- | --- |
| `get_system_info` | Show OS, runtime, roots, and active policy | Runs immediately |
| `list_directory` | Return a bounded directory listing | Runs immediately |
| `read_text_file` | Read bounded UTF-8 text | Runs immediately |
| `write_text_file` | Atomically create or replace a file | Asks locally |
| `run_command` | Run an executable with an argument array | Reads run; writes ask |
| `get_pending_approvals` | List unexpired approval requests | Runs immediately |

Commands use `shell: false`. Operators such as `&&`, pipes, redirects, glob expansion, and command substitution are not interpreted.

When approval is required, the tool returns a short-lived ID and an exact local command:

```bash
terminalbridge approvals
terminalbridge approve a1b2c3d4e5f6
# or
terminalbridge deny a1b2c3d4e5f6
```

Approvals expire after 15 minutes, match one exact action, and are consumed once.

## Configuration

`terminalbridge setup` creates `.terminalbridge.json` in the selected workspace. You can also create it manually with `terminalbridge init`.

```json
{
  "$schema": "./config.schema.json",
  "roots": ["."],
  "approvalMode": "smart",
  "allowedPrograms": ["git", "rg", "node", "npm"],
  "deniedPrograms": ["curl", "wget"],
  "timeoutMs": 30000,
  "maxOutputBytes": 200000,
  "maxFileBytes": 1000000,
  "audit": true,
  "allowDangerous": false
}
```

CLI flags override the file. Relative roots resolve from the configuration directory. Without a configuration or `--root`, the current directory is the only root.

Useful server flags:

```text
--root <path...>             one or more workspace roots
--approval-mode <mode>       smart, always, or off
--allowed-program <name...>  executable allowlist
--denied-program <name...>   executable denylist
--timeout <ms>               command ceiling, up to 5 minutes
--max-output <bytes>         combined stdout/stderr ceiling
--max-file <bytes>           built-in text tool ceiling
--no-audit                   disable audit records
--allow-dangerous            permit host-level executables
```

In `ask` and `auto`, host-level programs such as `sudo` remain blocked unless `allowDangerous` is enabled; when enabled, they still require approval. `full` lifts the built-in host-program block as well as server-side approvals. Explicit `allowedPrograms` and `deniedPrograms` configuration is always respected.

Local state defaults to `~/.terminalbridge`:

- `access-mode.json` — current `ask`, `auto`, or `full` selection
- `approvals.json` — pending and recently decided approvals
- `audit.jsonl` — action metadata, exit status, and duration; command output and file contents are not logged

Override the location with `TERMINALBRIDGE_STATE_DIR` or `--state-dir`.

## Local HTTP and MCP Inspector

Start a loopback-only Streamable HTTP endpoint:

```bash
terminalbridge serve --transport http --host 127.0.0.1 --port 5004 --root "$PWD"
```

Its MCP endpoint is `http://127.0.0.1:5004/mcp`, with health at `/healthz`. A bearer token is mandatory for non-loopback binds:

```bash
export TERMINALBRIDGE_TOKEN="replace-with-a-long-random-value"
terminalbridge serve --transport http --host 0.0.0.0 --port 5004 --root "$PWD"
```

For MCP Inspector:

```bash
npx @modelcontextprotocol/inspector@latest terminalbridge serve --root "$PWD"
```

## Develop and contribute

```bash
git clone https://github.com/Lohinth/terminalbridge.git
cd terminalbridge
npm install
npm run validate
```

The public library exports `loadConfig`, `setupWorkspace`, `TerminalService`, `createTerminalMcpServer`, `serveStdio`, and `serveHttp` for embedding.

See [SECURITY.md](SECURITY.md) for the threat model, [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines, [docs/architecture.md](docs/architecture.md) for the design, and [docs/publishing.md](docs/publishing.md) for releases.

## License

MIT
