import { describe, it, expect } from "vitest";
import { cursorAdapter } from "../cursor.js";

describe("cursorAdapter", () => {
  describe("classifyRequest", () => {
    it("returns 'main' for a well-formed Cursor chat request body", () => {
      expect(cursorAdapter.classifyRequest({ messages: [{ role: "user", content: "test" }] })).toBe("main");
    });
  });

  describe("extractUserText", () => {
    it("strips workspace context injections and returns the clean query", () => {
      const content = "<workspace>context</workspace>Hello<file-context>files</file-context>";
      expect(cursorAdapter.extractUserText(content)).toBe("Hello");
    });

    it("returns null when content contains no user text", () => {
      expect(cursorAdapter.extractUserText("<workspace>context</workspace>")).toBeNull();
    });

    it("handles array of text parts", () => {
      const content = [
        { type: "text", text: "<workspace>context</workspace>Hello" },
        { type: "text", text: " World<file-context>files</file-context>" }
      ];
      expect(cursorAdapter.extractUserText(content)).toBe("Hello\n World");
    });
  });
});
