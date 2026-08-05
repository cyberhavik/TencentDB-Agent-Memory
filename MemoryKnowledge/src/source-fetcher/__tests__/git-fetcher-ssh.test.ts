import { describe, it, expect, vi, beforeEach } from "vitest";
import { GitSourceFetcher } from "../git-fetcher.js";
import simpleGit from "simple-git";

vi.mock("simple-git");

describe("GitSourceFetcher SSH Support", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Setup simpleGit mock for fetch/clone
    const mockGit = {
      clone: vi.fn().mockResolvedValue(undefined),
      revparse: vi.fn().mockResolvedValue("123456789012\n"),
    };
    (simpleGit as any).mockReturnValue(mockGit);
  });

  describe("validate()", () => {
    it("throws on git:// URLs unconditionally", () => {
      const fetcher = new GitSourceFetcher();
      expect(() => fetcher.validate("git://github.com/a/b.git")).toThrow(/git:\/\/ is not supported/);
    });

    it("throws on SSH URL without configured keyPath", () => {
      const fetcher = new GitSourceFetcher();
      expect(() => fetcher.validate("git@github.com:a/b.git")).toThrow(/no ssh.keyPath configured/);
    });

    it("throws when SSH host resolves to a private address", () => {
      const fetcher = new GitSourceFetcher({
        ssrfCheck: true,
        ssh: { keyPath: "/path/to/key" }
      });
      expect(() => fetcher.validate("git@192.168.1.1:repo.git")).toThrow(/repo_url must not point to private/);
    });

    it("accepts private host when ssrfCheck is false", () => {
      const fetcher = new GitSourceFetcher({
        ssrfCheck: false,
        ssh: { keyPath: "/path/to/key" }
      });
      expect(() => fetcher.validate("git@192.168.1.1:repo.git")).not.toThrow();
    });

    it("accepts valid SSH URL with keyPath", () => {
      const fetcher = new GitSourceFetcher({
        ssrfCheck: true,
        ssh: { keyPath: "/path/to/key" }
      });
      expect(() => fetcher.validate("git@github.com:a/b.git")).not.toThrow();
    });
  });

  describe("fetch()", () => {
    it("injects GIT_SSH_COMMAND into simple-git env", async () => {
      const fetcher = new GitSourceFetcher({
        ssh: { keyPath: "/path/to/key", knownHostsPath: "/custom/known_hosts" }
      });
      await fetcher.fetch("git@github.com:a/b.git", "main", "/tmp/local");
      
      expect(simpleGit).toHaveBeenCalledWith(expect.objectContaining({
        env: expect.objectContaining({
          GIT_SSH_COMMAND: "ssh -i /path/to/key -o UserKnownHostsFile=/custom/known_hosts -o StrictHostKeyChecking=accept-new -o BatchMode=yes -o ConnectTimeout=15"
        })
      }));
    });
  });
});
