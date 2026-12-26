/**
 * Single source for expired-row retention DELETEs, shared by the app's cron
 * cleanup (`lib/jobs/cleanup.ts`) and the standalone `worker.js`.
 *
 * Each statement takes one cutoff parameter ($1) computed from `at` so tests
 * can pass a fixed instant and the worker can use the current clock.
 * `ticket_events` is intentionally absent: ticket history is retained forever.
 *
 * @param {Date} [at]
 * @returns {ReadonlyArray<{ label: string, sql: string, params: unknown[] }>}
 */
export function cleanupStatements(at = new Date()) {
  const cutoff = (days, hours = 0) => new Date(at.getTime() - (days * 86_400_000 + hours * 3_600_000));
  return [
    { label: "codes", sql: "DELETE FROM login_codes WHERE expires_at < $1::timestamptz", params: [cutoff(7)] },
    { label: "sessions", sql: "DELETE FROM sessions WHERE expires_at < $1::timestamptz", params: [cutoff(7)] },
    { label: "limits", sql: "DELETE FROM rate_limits WHERE window_start < $1::timestamptz", params: [cutoff(0, 2)] },
    // Inbound delivery receipts (G2/G9) only need to outlive a provider's retry window.
    { label: "receipts", sql: "DELETE FROM webhook_receipts WHERE received_at < $1::timestamptz", params: [cutoff(30)] },
    // Page-view history is retention-bound (400 days): the header total is a
    // rolling approximation, and the table stops growing forever.
    { label: "views", sql: "DELETE FROM page_daily_views WHERE day < $1::date", params: [cutoff(400).toISOString().slice(0, 10)] },
    { label: "notifications", sql: "DELETE FROM notifications WHERE created_at < $1::timestamptz", params: [cutoff(90)] },
    { label: "webhookDeliveries", sql: "DELETE FROM webhook_deliveries WHERE created_at < $1::timestamptz", params: [cutoff(30)] },
    { label: "automationRuns", sql: "DELETE FROM automation_runs WHERE created_at < $1::timestamptz", params: [cutoff(180)] },
    // Saved AI chats go 90 days after their last message, unless pinned; messages cascade.
    { label: "aiChats", sql: "DELETE FROM ai_chats WHERE updated_at < $1::timestamptz AND pinned_at IS NULL", params: [cutoff(90)] },
  ];
}
