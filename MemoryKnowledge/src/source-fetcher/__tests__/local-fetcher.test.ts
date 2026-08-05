import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { LocalFolderFetcher } from "../local-fetcher.js";

describe("LocalFolderFetcher", () => {
  let tempRoot: string;
  let allowedRoot: string;
  let fetcher: LocalFolderFetcher;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "local-fetcher-test-"));
    allowedRoot = path.join(tempRoot, "allowed");
    fs.mkdirSync(allowedRoot);
    fetcher = new LocalFolderFetcher({ allowedRoot });
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  describe("validate", () => {
    it("accepts valid directories inside allowedRoot", () => {
      const validDir = path.join(allowedRoot, "valid-repo");
      fs.mkdirSync(validDir);
      expect(() => fetcher.validate(validDir)).not.toThrow();
      expect(() => fetcher.validate(`file://${validDir}`)).not.toThrow();
    });

    it("rejects non-existent paths", () => {
      const missingPath = path.join(allowedRoot, "missing");
      expect(() => fetcher.validate(missingPath)).toThrow(/local source path does not exist/);
    });

    it("rejects files (non-directories)", () => {
      const filePath = path.join(allowedRoot, "file.txt");
      fs.writeFileSync(filePath, "hello");
      expect(() => fetcher.validate(filePath)).toThrow(/local source path is not a directory/);
    });

    it("rejects paths outside allowedRoot (path traversal)", () => {
      const outsideDir = path.join(tempRoot, "outside");
      fs.mkdirSync(outsideDir);
      expect(() => fetcher.validate(outsideDir)).toThrow(/path traversal/);
    });

    it("rejects path traversal using symlinks", () => {
      const outsideDir = path.join(tempRoot, "outside2");
      fs.mkdirSync(outsideDir);
      const symlinkInside = path.join(allowedRoot, "link-to-outside");
      fs.symlinkSync(outsideDir, symlinkInside);
      expect(() => fetcher.validate(symlinkInside)).toThrow(/path traversal/);
    });
  });

  describe("fetch / sync", () => {
    it("copies directory contents to localPath", async () => {
      const srcDir = path.join(allowedRoot, "src");
      fs.mkdirSync(srcDir);
      fs.writeFileSync(path.join(srcDir, "hello.txt"), "world");

      const destDir = path.join(tempRoot, "dest");
      const result = await fetcher.fetch(srcDir, "main", destDir);

      expect(result.localPath).toBe(destDir);
      expect(result.sourceType).toBe("local");
      expect(typeof result.version).toBe("string");
      expect(fs.readFileSync(path.join(destDir, "hello.txt"), "utf8")).toBe("world");
    });

    it("sync replaces localPath contents", async () => {
      const srcDir = path.join(allowedRoot, "src2");
      fs.mkdirSync(srcDir);
      fs.writeFileSync(path.join(srcDir, "data.txt"), "v1");

      const destDir = path.join(tempRoot, "dest2");
      await fetcher.fetch(srcDir, "main", destDir);
      
      // Modify source
      fs.writeFileSync(path.join(srcDir, "data.txt"), "v2");
      
      // Should overwrite
      await fetcher.sync(srcDir, "main", destDir);
      expect(fs.readFileSync(path.join(destDir, "data.txt"), "utf8")).toBe("v2");
    });
  });
});
