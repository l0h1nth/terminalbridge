# Connect ChatGPT Web to a local terminal

ChatGPT Web cannot connect directly to `localhost` or launch a local stdio process. For private development, OpenAI Secure MCP Tunnel creates an outbound-only connection from the developer machine to ChatGPT.

> Secure MCP Tunnel is for private and developer-mode use. It does not replace the stable public HTTPS MCP endpoint required for public plugin distribution.

## Prerequisites

- Node.js 20 or newer.
- ChatGPT Developer Mode enabled for the target workspace.
- A personal or organization Platform account with Tunnels Read, Manage, and Use.
- A tunnel associated with both the owning Platform organization and target ChatGPT workspace.
- The latest `tunnel-client` for the host OS and CPU architecture.

## Install and configure the server

```bash
npm install --global github:Lohinth/terminalbridge
terminalbridge setup --root "/absolute/path/to/your/project" --access auto
```

## Install tunnel-client

Download the latest archive from the OpenAI Platform Tunnel Settings page or the official `openai/tunnel-client` releases. Verify it against the published `SHA256SUMS.txt` before installing.

Run:

```bash
tunnel-client help quickstart
```

## Create a tunnel and runtime key

1. Open `https://platform.openai.com/settings/organization/tunnels`.
2. Create a tunnel and associate the target ChatGPT workspace.
3. Create a separate runtime API key in the same organization.
4. Never paste the runtime key into chat, source code, a command argument, or a committed file.

Load it without echoing it or placing the value in shell history:

```bash
read -rsp "OpenAI runtime API key: " CONTROL_PLANE_API_KEY
printf '\n'
export CONTROL_PLANE_API_KEY
```

## Configure the local stdio target

Replace the tunnel ID and absolute repository path:

```bash
tunnel-client init \
  --sample sample_mcp_stdio_local \
  --profile terminalbridge-local \
  --tunnel-id "tunnel_REPLACE_ME" \
  --mcp-command '/usr/bin/env -u CONTROL_PLANE_API_KEY terminalbridge serve --root "/absolute/path/to/your/project"'
```

The `env -u` wrapper prevents the child MCP server and commands it launches from inheriting the tunnel runtime key.

Validate and start:

```bash
tunnel-client doctor --profile terminalbridge-local --explain
tunnel-client run --profile terminalbridge-local
```

Keep `tunnel-client run` active during plugin discovery and every tool call.

## Create the ChatGPT plugin

1. Open `https://chatgpt.com/plugins`.
2. Select the plus button.
3. Choose **Tunnel** and select the associated tunnel.
4. Choose **No Auth**; transport authentication is handled by Secure MCP Tunnel.
5. Review and accept the custom MCP server warning.
6. Create the plugin and verify its discovered tools.

## Choose an access profile

```bash
terminalbridge access ask   # approve every action
terminalbridge access auto  # approve write/risky actions; default
terminalbridge access full  # no server-side approvals
terminalbridge access       # inspect the active mode
```

`full` also lifts the server's built-in block on host-level programs. Explicit program allowlists and denylists are still enforced. The MCP host may enforce additional confirmation independently. Tool annotations remain accurate regardless of the local access profile.

## Troubleshooting

If the tunnel is missing in ChatGPT, verify the ChatGPT workspace association and Tunnels Use permission. If plugin creation or tool discovery fails, keep `tunnel-client run` active and rerun `doctor --explain`.

If an API key is ever exposed, revoke it immediately and create a replacement.
