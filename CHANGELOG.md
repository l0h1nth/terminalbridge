# Changelog

All notable changes to this project will be documented here. The project follows Semantic Versioning.

## 1.0.0 - 2026-08-16

### Added

- TerminalBridge plugin and local MCP server for ChatGPT, Codex, and compatible clients.
- One-command workspace setup with `ask`, `auto`, and `full` access profiles.
- Focused system, directory, file, command, and approval tools.
- Stdio and stateless Streamable HTTP transports.
- Canonical workspace-root and symlink checks for built-in file operations.
- Direct process spawning without implicit shell evaluation.
- Command timeout, file-size, output-size, and request-size limits.
- Conservative risk classification and single-use local approvals.
- JSON configuration, schema, doctor command, audit metadata, tests, CI, and npm packaging.
- Trusted read-only commands such as `whoami` run without local approval in auto mode.
