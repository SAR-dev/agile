/** Fixed demo identities used by db/seed.ts. Extracted as a pure module so
 * tests/e2e can import the same ids instead of hardcoding copies. */
export const SEED_IDS = {
  owner: "00000000-0000-4000-8000-000000000001",
  member: "00000000-0000-4000-8000-000000000002",
  viewer: "00000000-0000-4000-8000-000000000003",
  admin: "00000000-0000-4000-8000-000000000004",
  workspace: "00000000-0000-4000-8000-000000000010",
  project: "00000000-0000-4000-8000-000000000020",
  labelFrontend: "00000000-0000-4000-8000-000000000030",
  labelBackend: "00000000-0000-4000-8000-000000000031",
  epic: "00000000-0000-4000-8000-000000000040",
  story: "00000000-0000-4000-8000-000000000041",
  subtask: "00000000-0000-4000-8000-000000000042",
  sprint: "00000000-0000-4000-8000-000000000050",
  sprintHistory: "00000000-0000-4000-8000-000000000051",
  sprintZero: "00000000-0000-4000-8000-000000000052",
  sprintZeroHistory: "00000000-0000-4000-8000-000000000053",
  comment: "00000000-0000-4000-8000-000000000060",
  reply: "00000000-0000-4000-8000-000000000061",
  space: "00000000-0000-4000-8000-000000000070",
  page: "00000000-0000-4000-8000-000000000071",
  pageVersion: "00000000-0000-4000-8000-000000000072",
  pageComment: "00000000-0000-4000-8000-000000000073",
  meeting: "00000000-0000-4000-8000-000000000074",
  meetingActionItem: "00000000-0000-4000-8000-000000000075",
  notification: "00000000-0000-4000-8000-000000000080",
  template: "00000000-0000-4000-8000-000000000090",
  typeEpic: "00000000-0000-4000-8000-0000000000b0",
  typeStory: "00000000-0000-4000-8000-0000000000b1",
  typeTask: "00000000-0000-4000-8000-0000000000b2",
  typeBug: "00000000-0000-4000-8000-0000000000b3",
  typeSubtask: "00000000-0000-4000-8000-0000000000b4",
  releaseDemo: "00000000-0000-4000-8000-0000000000c0",
  componentDemo: "00000000-0000-4000-8000-0000000000c1",
  statusTodo: "00000000-0000-4000-8000-0000000000a0",
  statusInProgress: "00000000-0000-4000-8000-0000000000a1",
  statusDone: "00000000-0000-4000-8000-0000000000a2",
} as const;

/** Sign-in addresses of the fixed demo users above (db/seed.ts inserts them; lib/auth/demo.ts offers three of them). */
export const SEED_EMAILS = {
  owner: "owner@example.test",
  member: "member@example.test",
  viewer: "viewer@example.test",
  admin: "admin@example.test",
} as const;

export type SeedIdKey = keyof typeof SEED_IDS;

/** 128-bit string hash (cyrb128), pure JS so this module stays importable from client bundles. */
function hash128(value: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < value.length; i += 1) {
    const k = value.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
}

/**
 * Stable UUID for one demo row, derived from its key (`seedId("ACME-12")`), so
 * extended demo data stays idempotent without a constant per row. The bits are
 * shaped like a v4 UUID (version nibble 4, variant 8..b) because the app
 * validates ids with `z.uuid()`; a raw hash would pass Postgres and fail routes.
 */
export function seedId(key: string): string {
  const raw = hash128(`agile-demo:${key}`)
    .map((part) => part.toString(16).padStart(8, "0"))
    .join("");
  const chars = raw.split("");
  chars[12] = "4";
  chars[16] = ((Number.parseInt(chars[16] ?? "0", 16) & 0x3) | 0x8).toString(16);
  const hex = chars.join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
