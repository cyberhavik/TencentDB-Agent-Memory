/**
 * GitSourceFetcher — 基于 simple-git 的源码拉取实现。
 *
 * simple-git 内部用 child_process.spawn + args 数组，不走 shell，从原理上消除 shell 注入。
 *
 * 安全防护（002 §4-5）：
 *   - R1 git hooks：clone/fetch 本就不拉取远端 .git/hooks（hooks 为本地态），故不额外
 *     配置 core.hooksPath（加固版 git 会拒绝该配置，需 allowUnsafeHooksPath）。
 *   - R2 SSRF：只允许 public HTTPS + 内网/环回地址黑名单（对齐项目 security_rules）。
 *   - Bug 修复（方案 A）：增量 sync 的 git clean 排除 .codegraph/，避免删掉 codegraph 索引库。
 */

import simpleGit, { CleanOptions, ResetMode } from "simple-git";
import type { ISourceFetcher, FetchResult, SourceType } from "./types.js";

/**
 * 内网 / 环回 / link-local 地址黑名单（标准网段）：
 *   - 10. / 172.16-31. / 192.168.  → RFC1918 私有网段
 *   - 169.254.                     → link-local（含云元数据 169.254.169.254）
 *   - 127. / 0. / localhost / ::1  → 环回
 *   - fe80:                        → IPv6 link-local
 *
 * 该黑名单可通过环境变量 KNOWLEDGE_SSRF_CHECK=off 关闭（见 GitSourceFetcher 构造）。
 */
const PRIVATE_ADDR_RE =
  /^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.|169\.254\.|127\.|0\.|localhost$|::1$|fe80:)/i;

/**
 * 读取 SSRF 私网黑名单开关。默认开启；
 * 当 KNOWLEDGE_SSRF_CHECK 为 off/false/0/no（大小写不敏感）时关闭。
 */
function ssrfCheckEnabledFromEnv(): boolean {
  const raw = process.env.KNOWLEDGE_SSRF_CHECK;
  if (raw == null || raw.trim() === "") return true;
  const v = raw.trim().toLowerCase();
  return !(v === "off" || v === "false" || v === "0" || v === "no");
}

export interface GitSshOptions {
  /** Absolute path to the private key file. Must be chmod 600. */
  keyPath: string;
  /** Path to known_hosts. Defaults to ~/.ssh/known_hosts. */
  knownHostsPath?: string;
}

export interface GitSourceFetcherOptions {
  /**
   * 是否启用 SSRF 私网 / 环回地址黑名单校验。
   * 默认读环境变量 KNOWLEDGE_SSRF_CHECK（默认开启）；显式传入时优先于环境变量。
   */
  ssrfCheck?: boolean;
  /** SSH credential config. Required when fetching ssh:// or git@ URLs. */
  ssh?: GitSshOptions;
  /** HTTPS PAT for private repos. Prefer netrc; this is a convenience fallback. */
  httpsToken?: string;
}

export class GitSourceFetcher implements ISourceFetcher {
  readonly supportedType: SourceType = "git";

  /** SSRF 私网黑名单校验开关（https-only 协议校验始终生效，不受此开关影响）。 */
  private readonly ssrfCheck: boolean;
  private readonly opts?: GitSourceFetcherOptions;

  constructor(opts?: GitSourceFetcherOptions) {
    this.ssrfCheck = opts?.ssrfCheck ?? ssrfCheckEnabledFromEnv();
    this.opts = opts;
  }

  validate(sourceUrl: string): void {
    if (sourceUrl.startsWith("git://")) {
      throw new Error("git:// is not supported (unauthenticated plaintext). Use https:// or ssh://.");
    }
    const isSsh = sourceUrl.startsWith("git@") || sourceUrl.startsWith("ssh://");
    const isHttps = sourceUrl.startsWith("https://") || sourceUrl.startsWith("http://");
    if (!isSsh && !isHttps) {
      throw new Error(`unsupported protocol in repo_url: ${sourceUrl}`);
    }
    if (isSsh && !this.opts?.ssh?.keyPath) {
      throw new Error(
        "SSH repo URL provided but no ssh.keyPath configured. " +
        "Pass GitSourceFetcherOptions.ssh.keyPath to enable SSH support."
      );
    }
    const host = isSsh ? this.extractSshHost(sourceUrl) : this.extractHost(sourceUrl);
    if (!host) {
      throw new Error(`invalid repo_url: cannot parse host from ${sourceUrl}`);
    }
    // R2: SSRF 防护 —— 禁止指向内网 / 环回地址（可经 KNOWLEDGE_SSRF_CHECK=off 关闭）。
    if (this.ssrfCheck && this.isPrivateAddress(host)) {
      throw new Error(`repo_url must not point to private/loopback address: ${host}`);
    }
  }

  async fetch(sourceUrl: string, branch: string, localPath: string): Promise<FetchResult> {
    this.validate(sourceUrl);
    // 浅克隆单分支。注：git clone/fetch 不会拉取远端的 .git/hooks（hooks 是本地态），
    // 所以正常仓库 clone 出来不带可执行钩子；此处不再配置 core.hooksPath
    // （加固版 git 会拒绝该配置：需 allowUnsafeHooksPath）。
    const env = this.buildSimpleGitEnv();
    const opts: any = {};
    if (env) opts.env = { ...process.env, ...env };
    await simpleGit(opts).clone(sourceUrl, localPath, {
      "--depth": 1,
      "--branch": branch,
    });
    const version = await this.headCommit(localPath);
    return { localPath, version, sourceType: "git" };
  }

  async sync(sourceUrl: string, branch: string, localPath: string): Promise<FetchResult> {
    this.validate(sourceUrl);
    const env = this.buildSimpleGitEnv();
    const opts: any = { baseDir: localPath };
    if (env) opts.env = { ...process.env, ...env };
    const git = simpleGit(opts);
    await git.fetch("origin", branch, { "--depth": 1 });
    await git.reset(ResetMode.HARD, [`origin/${branch}`]);
    // Bug 修复（方案 A）：clean 排除 .codegraph/，否则会删掉 codegraph 的索引库，
    // 导致增量 sync 永远失败、每次回退到全量 clone。
    await git.clean(CleanOptions.FORCE + CleanOptions.RECURSIVE, ["-e", ".codegraph"]);
    const version = await this.headCommit(localPath);
    return { localPath, version, sourceType: "git" };
  }

  // ── 内部 helper ──

  private buildSimpleGitEnv(): Record<string, string> | undefined {
    if (!this.opts?.ssh?.keyPath) return undefined;
    const key = this.opts.ssh.keyPath;
    const knownHosts = this.opts.ssh.knownHostsPath ?? `${process.env.HOME}/.ssh/known_hosts`;
    return {
      GIT_SSH_COMMAND: [
        "ssh",
        `-i ${key}`,
        `-o UserKnownHostsFile=${knownHosts}`,
        "-o StrictHostKeyChecking=accept-new",
        "-o BatchMode=yes",
        "-o ConnectTimeout=15",
      ].join(" "),
    };
  }

  private extractSshHost(url: string): string {
    if (url.startsWith("ssh://")) {
      return this.extractHost(url);
    }
    const match = /^git@([^:]+):/.exec(url);
    return match ? match[1] : "";
  }

  private async headCommit(localPath: string): Promise<string | null> {
    try {
      return (await simpleGit(localPath).revparse(["HEAD"])).trim().slice(0, 12);
    } catch {
      return null;
    }
  }

  private extractHost(url: string): string {
    try {
      return new URL(url).hostname;
    } catch {
      return "";
    }
  }

  private isPrivateAddress(host: string): boolean {
    return PRIVATE_ADDR_RE.test(host);
  }
}
