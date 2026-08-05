import { MemoryStorage } from "../memory-storage.js";
import { runProxyStorageContractTests } from "./contract.js";

runProxyStorageContractTests(
  "MemoryStorage",
  () => new MemoryStorage(),
  () => {}
);
