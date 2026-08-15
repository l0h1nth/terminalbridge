# Security policy

## Supported versions

Security fixes are applied to the latest published major version. Maintainers may backport a fix when an older release remains widely deployed.

## Report a vulnerability

Do not open a public issue for a vulnerability. Use [GitHub private vulnerability reporting](https://github.com/l0h1nth/terminalbridge/security/advisories/new). Maintainers should enable private reporting under **Settings → Security → Code security** after creating the repository.

Include the affected version, operating system, configuration, reproduction steps, impact, and any suggested mitigation. Avoid including real credentials or private file content.

## Threat model

This package assumes:

- The machine owner intentionally starts and configures the server.
- A ChatGPT conversation or model action can be malicious or mistaken.
- Read operations should remain within configured roots where the server implements them.
- Mutations need explicit, exact, short-lived local authorization by default.
- The HTTP endpoint is local unless an operator deliberately exposes it.

The package defends against common accidental failures with canonical path checks, symlink escape checks for built-in file tools, no implicit shell, program policies, timeouts, bounded output, a request-size check, atomic writes, single-use approvals, and audit metadata.

The `full` access profile intentionally disables server-side approvals and the built-in host-program block. It is an explicit trust decision, not a sandboxed mode. User-configured `allowedPrograms` and `deniedPrograms` lists still apply.

## Important boundary

`run_command` starts a normal host process. Workspace roots constrain its working directory but cannot constrain what that program itself accesses. Arguments can name paths outside a root, programs can read inherited environment variables, and programs can use the network. The risk classifier is a policy aid, not a sandbox or malware detector.

For strong isolation, run the server as a dedicated low-privilege account or inside a container/VM with only the intended workspace mounted, a read-only host filesystem, a restricted network, resource limits, and a minimal environment. Prefer an `allowedPrograms` list and `approvalMode: "always"` for sensitive work.

Never publish an unauthenticated terminal endpoint to the internet. Use TLS, authentication, rate limiting, logging controls, and an isolation boundary for any remotely reachable deployment.
