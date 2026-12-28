/**
 * Curates the normalized Kaggle export into a demo-friendly fixture (option B).
 * Deterministic: the same input always produces the same CSV.
 */

const PEOPLE = [
  "Ava Chen",
  "Liam Patel",
  "Maya Sato",
  "Noah Brooks",
  "Sofia Rossi",
  "Ethan Park",
  "Zoe Martin",
  "Omar Haddad",
  "Emma Wilson",
  "Kai Nakamura",
  "Nora Lind",
  "Leo Garcia",
];

const LABELS = ["ui", "backend", "performance", "regression", "auth", "windows", "git", "onboarding", "docs", "security"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Today's anchor for the demo window, frozen so the committed CSV stays stable. */
const END = new Date("2026-12-27T12:00:00Z");
const WINDOW_DAYS = 90;

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

function pick<T>(list: readonly T[], seed: string): T {
  return list[hash(seed) % list.length] as T;
}

function person(raw: string): string {
  const clean = raw.trim();
  if (/^[0-9a-f]{8,}$/i.test(clean)) return pick(PEOPLE, `person:${clean}`);
  return clean || pick(PEOPLE, `person:empty`);
}

function formatDate(date: Date): string {
  const day = String(date.getUTCDate());
  const month = MONTHS[date.getUTCMonth()] ?? "Jan";
  const year = date.getUTCFullYear();
  const hours24 = date.getUTCHours();
  const ampm = hours24 < 12 ? "AM" : "PM";
  const hours = hours24 % 12 || 12;
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${day}/${month}/${year} ${hours}:${minutes} ${ampm}`;
}

function cleanDescription(raw: string): string {
  const text = raw
    .replace(/\xa0/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
  if (!text) return "";
  const capped = text.length > 1800 ? `${text.slice(0, 1800).trimEnd()}…` : text;
  // Restore readable paragraph breaks where HTML/wiki markup was flattened.
  const sentences = capped.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? [capped];
  const paragraphs: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current.length + sentence.length > 320 && current) {
      paragraphs.push(current.trim());
      current = sentence.trim();
    } else {
      current += sentence;
    }
  }
  if (current.trim()) paragraphs.push(current.trim());
  return paragraphs.join("\n\n").slice(0, 2000);
}

/**
 * Rewrites a normalized import.csv table into curated demo data while keeping
 * every source summary and description as the basis.
 */
export function curateRows(columns: string[], rows: string[][]): string[][] {
  const idx = (name: string) => columns.indexOf(name);
  const iKey = idx("ticket key");
  const iType = idx("ticket type");
  const iStatus = idx("status");
  const iPriority = idx("priority");
  const iAssignee = idx("assignee");
  const iReporter = idx("reporter");
  const iCreated = idx("created");
  const iUpdated = idx("updated");
  const iDescription = idx("description");
  const iSummary = idx("summary");
  const iLabels = idx("labels");
  if (iKey < 0) throw new Error("curateRows requires a ticket key column");

  const summaries = new Map<string, number>();
  const sorted = [...rows].sort((a, b) => (a[iKey] ?? "").localeCompare(b[iKey]));
  const total = sorted.length;

  return sorted.map((row, index) => {
    const next = [...row];
    const rawKey = next[iKey] ?? "";
    const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(rawKey);
    const number = match?.[2] ?? String(index + 1);
    const key = `${(match?.[1] ?? "SRC").slice(0, 4)}-${number}`;
    next[iKey] = key;
    const seed = `ticket:${key}`;
    const roll = hash(seed) % 100;

    if (iSummary >= 0) {
      const summary = (next[iSummary] ?? "").trim() || "(no summary)";
      const count = (summaries.get(summary) ?? 0) + 1;
      summaries.set(summary, count);
      next[iSummary] = count > 1 ? `${summary} (#${number})` : summary;
    }
    if (iDescription >= 0) next[iDescription] = cleanDescription(next[iDescription] ?? "");
    if (iReporter >= 0) next[iReporter] = person(next[iReporter] ?? "");
    if (iAssignee >= 0) next[iAssignee] = roll < 65 ? pick(PEOPLE, `assign:${key}`) : "";

    if (iStatus >= 0) {
      next[iStatus] =
        (next[iStatus] ?? "").trim().toLowerCase() === "closed" ? "Done" : roll < 25 ? "Done" : roll < 45 ? "In Progress" : "To Do";
    }
    if (iType >= 0) {
      next[iType] = index < 10 ? "Epic" : roll < 35 ? "Story" : roll < 70 ? "Task" : "Bug";
    }
    if (iPriority >= 0) {
      next[iPriority] = roll < 8 ? "Highest" : roll < 25 ? "High" : roll < 60 ? "Medium" : roll < 90 ? "Low" : "Lowest";
    }
    if (iLabels >= 0) {
      next[iLabels] = roll < 40 ? [pick(LABELS, `l1:${key}`), roll < 12 ? pick(LABELS, `l2:${key}`) : null].filter(Boolean).join("; ") : "";
    }
    if (iCreated >= 0 && iUpdated >= 0) {
      const createdDaysAgo = Math.round((1 - index / Math.max(1, total - 1)) * WINDOW_DAYS);
      const created = new Date(END.getTime() - createdDaysAgo * 86_400_000 - (hash(`h:${key}`) % 86_400_000));
      const updatedOffset = roll < 30 ? 0 : hash(`u:${key}`) % (10 * 86_400_000);
      const updated = new Date(Math.min(END.getTime(), created.getTime() + updatedOffset));
      next[iCreated] = formatDate(created);
      next[iUpdated] = formatDate(updated);
    }
    return next;
  });
}
