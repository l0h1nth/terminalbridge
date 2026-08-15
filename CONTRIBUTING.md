# Contributing

Thanks for helping improve TerminalBridge.

## Local workflow

Use Node.js 20 or newer, then run:

```bash
npm install
npm run check
npm test
npm run build
npm pack --dry-run
```

Or run the complete gate:

```bash
npm run validate
```

Add tests for behavior changes. Security-sensitive changes should include adversarial cases for traversal, symlinks, approval reuse, output bounds, timeouts, program classification, or HTTP authentication as applicable.

## Design rules

- Keep MCP tools focused on one recognizable user goal.
- Do not add a string-to-shell execution path.
- Default new capabilities to least privilege and bounded input/output.
- Treat annotations as metadata, not as a replacement for server-side checks.
- Do not log file contents, command output, tokens, or environment values.
- Keep stdout reserved for stdio MCP protocol messages; diagnostics go to stderr.
- Document security boundaries without claiming that workspace roots sandbox subprocesses.

Use Conventional Commit-style subjects when practical, such as `feat:`, `fix:`, `docs:`, `test:`, and `chore:`. Add user-visible changes to `CHANGELOG.md`.

## Pull requests

1. Open an issue for substantial behavior or security-policy changes.
2. Keep each pull request focused on one outcome.
3. Add or update tests and documentation.
4. Confirm `npm run validate` passes.
5. Call out any effect on approval, filesystem, network, authentication, or logging boundaries.
