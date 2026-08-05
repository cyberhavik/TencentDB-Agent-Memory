import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { ProxyStorage } from "../proxy-storage.js";

export function runProxyStorageContractTests(
  name: string,
  createStorage: () => Promise<ProxyStorage> | ProxyStorage,
  cleanup: () => Promise<void> | void
) {
  describe(`${name} Contract`, () => {
    let storage: ProxyStorage;

    beforeEach(async () => {
      storage = await createStorage();
    });

    afterEach(async () => {
      await cleanup();
    });

    it("putJSON / getJSON", async () => {
      await storage.putJSON("test/key1", { foo: "bar" });
      const val = await storage.getJSON<{ foo: string }>("test/key1");
      expect(val).toEqual({ foo: "bar" });
    });

    it("getJSON returns null if not found", async () => {
      const val = await storage.getJSON("test/not-found");
      expect(val).toBeNull();
    });

    it("putText / getText", async () => {
      await storage.putText("test/key2", "hello world");
      const val = await storage.getText("test/key2");
      expect(val).toBe("hello world");
    });

    it("getText returns null if not found", async () => {
      const val = await storage.getText("test/not-found");
      expect(val).toBeNull();
    });

    it("exists", async () => {
      expect(await storage.exists("test/key3")).toBe(false);
      await storage.putText("test/key3", "test");
      expect(await storage.exists("test/key3")).toBe(true);
    });

    it("putJSONIfAbsent", async () => {
      const res1 = await storage.putJSONIfAbsent("test/key4", { step: 1 });
      expect(res1).toBe(true);
      expect(await storage.getJSON("test/key4")).toEqual({ step: 1 });

      const res2 = await storage.putJSONIfAbsent("test/key4", { step: 2 });
      expect(res2).toBe(false);
      expect(await storage.getJSON("test/key4")).toEqual({ step: 1 }); // unchanged
    });

    it("putTextIfAbsent", async () => {
      const res1 = await storage.putTextIfAbsent("test/key5", "v1");
      expect(res1).toBe(true);
      expect(await storage.getText("test/key5")).toBe("v1");

      const res2 = await storage.putTextIfAbsent("test/key5", "v2");
      expect(res2).toBe(false);
      expect(await storage.getText("test/key5")).toBe("v1"); // unchanged
    });

    it("del", async () => {
      await storage.putText("test/key6", "test");
      expect(await storage.exists("test/key6")).toBe(true);
      await storage.del("test/key6");
      expect(await storage.exists("test/key6")).toBe(false);
    });

    it("delPrefix", async () => {
      await storage.putText("test/prefix/a", "1");
      await storage.putText("test/prefix/b", "2");
      await storage.putText("test/other/c", "3");

      const count = await storage.delPrefix("test/prefix/");
      expect(count).toBe(2);
      expect(await storage.exists("test/prefix/a")).toBe(false);
      expect(await storage.exists("test/prefix/b")).toBe(false);
      expect(await storage.exists("test/other/c")).toBe(true);
    });

    it("listNames", async () => {
      await storage.putText("test/list/a.json", "1");
      await storage.putText("test/list/b.json", "2");
      await storage.putText("test/other/c.json", "3");

      const names = await storage.listNames("test/list/");
      expect(names.sort()).toEqual(["a.json", "b.json"]);
    });
  });
}
