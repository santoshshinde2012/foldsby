/** Bounds shared by the filing policy, storage schemas and Undo. */
export const BOOKMARK_LIMITS = {
  MAX_FOLDER_NAME_CHARS: 60,
  MAX_RATIONALE_CHARS: 200,
  MAX_FILING_RULES: 300,
  CORRECTION_WINDOW_MS: 7 * 24 * 60 * 60 * 1000,
  RULE_RETIRE_MISSES: 2,
} as const;
