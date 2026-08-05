/**
 * Cursor request classifier.
 * Strategy: autocomplete -> "sidequery", composer -> "fork", chat -> "main".
 * Conservative default: returns "main" until Phase 1-A research is complete.
 */
import type { RequestKind } from "../agent-adapters/types.js";

export function classifyCursorRequest(body: Record<string, unknown>): RequestKind {
  // TODO: implement fingerprint-based classification after cursor-adapter-research.md
  void body;
  return "main";
}
