import Database from "better-sqlite3";
import { SqliteStorage } from "../sqlite-storage.js";
import { runProxyStorageContractTests } from "./contract.js";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

let tempDbPath: string;
let db: Database.Database;

runProxyStorageContractTests(
  "SqliteStorage",
  () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sqlite-storage-test-"));
    tempDbPath = path.join(tempDir, "test.db");
    db = new Database(tempDbPath);
    return new SqliteStorage(db);
  },
  () => {
    if (db) {
      db.close();
    }
    if (tempDbPath) {
      try {
        fs.rmSync(path.dirname(tempDbPath), { recursive: true, force: true });
      } catch (e) {
        // ignore
      }
    }
  }
);
