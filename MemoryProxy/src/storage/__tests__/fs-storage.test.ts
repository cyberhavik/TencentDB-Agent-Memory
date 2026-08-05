import { FsStorage } from "../fs-storage.js";
import { runProxyStorageContractTests } from "./contract.js";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

let tempDir: string;

runProxyStorageContractTests(
  "FsStorage",
  () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "fs-storage-test-"));
    return new FsStorage(tempDir);
  },
  () => {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
);
