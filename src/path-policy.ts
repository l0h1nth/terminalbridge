import fs from "node:fs";
import path from "node:path";
import { TerminalBridgeError } from "./errors.js";
import type { TerminalConfig } from "./types.js";
import { isPathInside } from "./utils.js";

export class PathPolicy {
  public constructor(private readonly config: Pick<TerminalConfig, "roots">) {}

  public get roots(): readonly string[] {
    return this.config.roots;
  }

  public resolveDirectory(input?: string): string {
    const lexical = this.resolveLexical(input ?? ".");
    let real: string;
    try {
      real = fs.realpathSync(lexical);
    } catch {
      throw new TerminalBridgeError(`Directory does not exist: ${lexical}`, "PATH_NOT_FOUND");
    }
    if (!fs.statSync(real).isDirectory()) {
      throw new TerminalBridgeError(`Not a directory: ${real}`, "NOT_A_DIRECTORY");
    }
    this.assertInside(real);
    return real;
  }

  public resolveReadableFile(input: string): string {
    const lexical = this.resolveLexical(input);
    let real: string;
    try {
      real = fs.realpathSync(lexical);
    } catch {
      throw new TerminalBridgeError(`File does not exist: ${lexical}`, "PATH_NOT_FOUND");
    }
    this.assertInside(real);
    if (!fs.statSync(real).isFile()) {
      throw new TerminalBridgeError(`Not a regular file: ${real}`, "NOT_A_FILE");
    }
    return real;
  }

  public resolveWritableFile(input: string): string {
    const lexical = this.resolveLexical(input);
    this.assertInside(lexical);
    if (fs.existsSync(lexical)) {
      const real = fs.realpathSync(lexical);
      this.assertInside(real);
      if (!fs.statSync(real).isFile()) throw new TerminalBridgeError(`Not a regular file: ${real}`, "NOT_A_FILE");
      return real;
    }
    const parent = fs.realpathSync(path.dirname(lexical));
    this.assertInside(parent);
    return path.join(parent, path.basename(lexical));
  }

  public ensureDirectory(input: string): string {
    const lexical = this.resolveLexical(input);
    this.assertInside(lexical);
    const root = this.config.roots.find((candidate) => isPathInside(lexical, candidate));
    if (!root) throw new TerminalBridgeError("Directory is outside workspace roots", "PATH_OUTSIDE_ROOT");
    const segments = path.relative(root, lexical).split(path.sep).filter(Boolean);
    let current = root;
    for (const segment of segments) {
      current = path.join(current, segment);
      if (!fs.existsSync(current)) fs.mkdirSync(current);
      const real = fs.realpathSync(current);
      this.assertInside(real);
      if (!fs.statSync(real).isDirectory()) {
        throw new TerminalBridgeError(`Not a directory: ${real}`, "NOT_A_DIRECTORY");
      }
      current = real;
    }
    return current;
  }

  private resolveLexical(input: string): string {
    if (input.includes("\0")) throw new TerminalBridgeError("Paths cannot contain null bytes", "INVALID_PATH");
    return path.resolve(this.config.roots[0] ?? process.cwd(), input);
  }

  private assertInside(candidate: string): void {
    if (!this.config.roots.some((root) => isPathInside(candidate, root))) {
      throw new TerminalBridgeError("Path is outside the configured workspace roots", "PATH_OUTSIDE_ROOT", {
        candidate,
        roots: this.config.roots,
      });
    }
  }
}
