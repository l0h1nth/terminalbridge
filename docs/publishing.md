# Publishing checklist

## One-time setup

1. Choose the final npm package name and verify it with `npm view <name>`.
2. Update `name`, `author`, `repository`, `bugs`, and `homepage` in `package.json`.
3. Create the GitHub repository and enable private vulnerability reporting.
4. Add an npm trusted publisher for the GitHub Actions release workflow, or create an npm automation token named `NPM_TOKEN`.
5. Turn on branch protection and required CI checks.

## Every release

1. Review dependency updates and `npm audit` output.
2. Update the version and `CHANGELOG.md`.
3. Run `npm ci`, `npm run check`, `npm test`, and `npm run build` on a clean checkout.
4. Inspect `npm pack --dry-run`; source, tests, local state, and secrets must not be included.
5. Test the tarball in a temporary project and connect with MCP Inspector.
6. Tag the exact commit and create a GitHub Release. The release workflow publishes with npm provenance.
7. Install the published package with `npx -y <name>@<version> doctor` and verify the registry contents.

Do not publish a remotely reachable demo that can execute commands on a maintainer workstation. A hosted demonstration should run in a disposable, tightly restricted sandbox with no secrets or persistent data.
