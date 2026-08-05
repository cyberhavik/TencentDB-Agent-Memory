/**
 * LocalFolderFetcher — copies a local directory as a knowledge source.
 *
 * Security: path traversal prevention via realpathSync + allowedRoot check.
 * Version tracking: directory mtime (ms) as a proxy for version string.
 */
import fs from "node:fs";
import path from "node:path";
import type { ISourceFetcher, FetchResult, SourceType } from "./types.js";

export interface LocalSourceFetcherOptions {
  /** All sourceUrls must resolve under this path. Defaults to process.cwd(). */
  allowedRoot?: string;
}

export class LocalFolderFetcher implements ISourceFetcher {
  readonly supportedType: SourceType = "local";
  private readonly allowedRoot: string;

  constructor(opts?: LocalSourceFetcherOptions) {
    this.allowedRoot = opts?.allowedRoot ?? process.cwd();
  }

  validate(sourceUrl: string): void {
    const resolved = this.resolvePath(sourceUrl);
    if (!resolved.startsWith(this.allowedRoot + path.sep) && resolved !== this.allowedRoot) {
      throw new Error(
        `path traversal: ${sourceUrl} resolves to ${resolved}, ` +
        `which is outside allowedRoot (${this.allowedRoot})`
      );
    }
    if (!fs.existsSync(resolved)) {
      throw new Error(`local source path does not exist: ${resolved}`);
    }
    if (!fs.statSync(resolved).isDirectory()) {
      throw new Error(`local source path is not a directory: ${resolved}`);
    }
  }

  async fetch(sourceUrl: string, _branch: string, localPath: string): Promise<FetchResult> {
    this.validate(sourceUrl);
    const src = this.resolvePath(sourceUrl);
    await fs.promises.cp(src, localPath, { recursive: true });
    return { localPath, version: this.mtimeVersion(src), sourceType: "local" };
  }

  async sync(sourceUrl: string, _branch: string, localPath: string): Promise<FetchResult> {
    await fs.promises.rm(localPath, { recursive: true, force: true });
    return this.fetch(sourceUrl, _branch, localPath);
  }

  private resolvePath(sourceUrl: string): string {
    const stripped = sourceUrl.startsWith("file://")
      ? new URL(sourceUrl).pathname
      : sourceUrl;
    try { return fs.realpathSync(stripped); }
    catch { return path.resolve(stripped); }
  }

  private mtimeVersion(localPath: string): string | null {
    try { return String(fs.statSync(localPath).mtimeMs); }
    catch { return null; }
  }
}
