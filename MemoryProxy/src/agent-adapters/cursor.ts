/**
 * Cursor IDE client adapter.
 * Research basis: docs/design/YYYY-MM-DD-cursor-adapter-research.md
 */
import { classifyCursorRequest } from "../common/cursor-request-classifier.js";
import { extractCursorUserText } from "../common/user-text-extractor.js";
import type { AgentAdapter } from "./types.js";

export const cursorAdapter: AgentAdapter = {
  agentKind: "cursor",
  classifyRequest(body) { return classifyCursorRequest(body); },
  extractUserText(content) { return extractCursorUserText(content); },
};
