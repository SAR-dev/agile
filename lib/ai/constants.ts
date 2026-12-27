/** Provider limits, caps and rate limits. */
export const TEST_TIMEOUT_MS = 10_000;
export const ASSIST_TIMEOUT_MS = 45_000;
export const MAX_RESPONSE_BYTES = 1024 * 1024;
export const MAX_OUTPUT_CHARS = 20_000;

/** Japanese costs more tokens per character, so the draft cap is per locale. */
export const DRAFT_MAX_TOKENS = { en: 700, ja: 1_200 } as const;
/** Chat replies may carry code or step-by-step answers, so they get more room than a draft. */
export const CHAT_MAX_TOKENS = { en: 2_000, ja: 3_000 } as const;

export const INPUT_LIMITS = { title: 300, instruction: 500, currentText: 12_000 } as const;

export const AI_RATE_LIMITS = {
  save: { limit: 30, windowMs: 60 * 60 * 1000 },
  test: { limit: 10, windowMs: 10 * 60 * 1000 },
  useUser: { limit: 20, windowMs: 5 * 60 * 1000 },
  useWorkspace: { limit: 100, windowMs: 60 * 60 * 1000 },
  // Saved chats: no AI call, but database work. Search runs as the person types.
  chatSearch: { limit: 120, windowMs: 60 * 1000 },
  chatData: { limit: 120, windowMs: 60 * 1000 },
} as const;
