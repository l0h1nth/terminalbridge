# Architecture

```text
ChatGPT Web plugin
   │
   ├── stdio ──────────────────────┐
   └── Streamable HTTP (/mcp) ─────┤
                                   ▼
                            MCP tool registry
                                   │
                    ┌──────────────┼──────────────┐
                    ▼              ▼              ▼
               Path policy    Risk policy   Approval store
                    │              │              │
                    └──────────────┼──────────────┘
                                   ▼
                           Terminal service
                            │             │
                            ▼             ▼
                     built-in files   process spawn
                                      (shell: false)
```

`TerminalService` is the behavior boundary shared by both transports. `PathPolicy` canonicalizes built-in file paths and checks configured roots. `RiskPolicy` applies executable configuration and conservative command classification. `ApprovalStore` persists short-lived action fingerprints so a separate local CLI process can approve an MCP request. `AuditLogger` stores metadata only.

The stdio server is a single long-lived MCP instance. HTTP uses stateless Streamable HTTP and creates an MCP server/transport pair per request, avoiding shared MCP session state. Approval state remains shared through the on-disk store.

The process runner uses argument arrays and `shell: false`, caps combined output, and terminates commands that exceed the configured deadline. This prevents shell metacharacter interpretation but does not isolate the child process from the host.
