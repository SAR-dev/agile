import type { EditorJson } from "@/lib/editor/validate-content";

/**
 * Block-level three-way merge for wiki documents (Git-style publish).
 *
 * `base` is the version both editors started from, `current` is what is
 * published now, `yours` is the incoming publish. Top-level blocks are the
 * merge units: a segment changed on only one side takes that side, identical
 * changes collapse, and segments changed differently on both sides become a
 * single `panel` conflict block holding both versions for manual resolution
 * in the editor. Equality is structural (JSON), so formatting-only touches
 * count as changes to that block.
 */

type Block = EditorJson;

function blocksOf(doc: EditorJson): Block[] {
  return Array.isArray(doc.content) ? doc.content : [];
}

/** Canonical stringify with sorted keys: jsonb storage reorders object keys, so structural equality cannot rely on insertion order. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

const keyCache = new WeakMap<object, string>();

/** Memoised per block object: every comparison below reuses the key instead of re-serialising the block. */
function keyOf(block: Block): string {
  const cached = keyCache.get(block);
  if (cached !== undefined) return cached;
  const key = stableStringify(block);
  keyCache.set(block, key);
  return key;
}

function sameBlocks(a: Block[], b: Block[]): boolean {
  return a.length === b.length && a.every((block, index) => keyOf(block) === keyOf(b[index] as Block));
}

/** Longest-common-subsequence alignment: base index → other index for equal blocks. */
function lcsMatches(baseKeys: string[], otherKeys: string[]): Map<number, number> {
  const rows = baseKeys.length;
  const cols = otherKeys.length;
  const dp: number[][] = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0));
  const at = (r: number, c: number): number => dp[r]?.[c] ?? 0;
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      const value = baseKeys[i] === otherKeys[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
      const row = dp[i];
      if (row) row[j] = value;
    }
  }
  const matches = new Map<number, number>();
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (baseKeys[i] === otherKeys[j]) {
      matches.set(i, j);
      i += 1;
      j += 1;
    } else if (at(i + 1, j) >= at(i, j + 1)) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return matches;
}

const label = (text: string): Block => ({ type: "paragraph", content: [{ type: "text", text, marks: [{ type: "bold" }] }] });

/** Warning panel holding both sides, each introduced by a bold label so the resolver can tell them apart. */
function conflictPanel(current: Block[], yours: Block[]): Block {
  return {
    type: "panel",
    attrs: { kind: "warning" },
    content: [
      label(CONFLICT_LABELS.current),
      ...(current.length > 0 ? current : [label(CONFLICT_LABELS.deleted)]),
      label(CONFLICT_LABELS.yours),
      ...(yours.length > 0 ? yours : [label(CONFLICT_LABELS.deleted)]),
    ],
  };
}

export const CONFLICT_LABELS = { current: "Current version", yours: "Your version", deleted: "(deleted)" } as const;

export type MergeResult = { doc: EditorJson; conflictBlocks: number };

const MAX_LCS_CELLS = 4_000_000;

export function mergeWikiDocs(base: EditorJson, current: EditorJson, yours: EditorJson): MergeResult {
  const baseBlocks = blocksOf(base);
  const currentBlocks = blocksOf(current);
  const yourBlocks = blocksOf(yours);

  // Oversized documents: fall back to whole-document three-way logic.
  if (baseBlocks.length * Math.max(currentBlocks.length, yourBlocks.length) > MAX_LCS_CELLS) {
    if (sameBlocks(currentBlocks, baseBlocks)) return { doc: yours, conflictBlocks: 0 };
    if (sameBlocks(yourBlocks, baseBlocks) || sameBlocks(currentBlocks, yourBlocks)) return { doc: current, conflictBlocks: 0 };
    return { doc: { type: "doc", content: [conflictPanel(currentBlocks, yourBlocks)] }, conflictBlocks: 1 };
  }

  const baseKeys = baseBlocks.map(keyOf);
  const currentMatches = lcsMatches(baseKeys, currentBlocks.map(keyOf));
  const yourMatches = lcsMatches(baseKeys, yourBlocks.map(keyOf));
  const anchors = [...currentMatches.keys()].filter((index) => yourMatches.has(index)).sort((a, b) => a - b);

  const out: Block[] = [];
  let conflictBlocks = 0;
  let prevBase = -1;
  let prevCurrent = -1;
  let prevYours = -1;

  const mergeSegment = (baseSeg: Block[], currentSeg: Block[], yourSeg: Block[]) => {
    if (sameBlocks(currentSeg, yourSeg)) return currentSeg;
    if (sameBlocks(currentSeg, baseSeg)) return yourSeg;
    if (sameBlocks(yourSeg, baseSeg)) return currentSeg;
    // Both sides only added blocks at this anchor: keep both (current first).
    if (baseSeg.length === 0) return [...currentSeg, ...yourSeg];
    // Equal-length segments (in-place edits): merge position by position so
    // disjoint paragraph edits still combine when no block is unchanged on
    // both sides to anchor on.
    if (currentSeg.length === baseSeg.length && yourSeg.length === baseSeg.length) {
      const out: Block[] = [];
      for (let i = 0; i < baseSeg.length; i += 1) {
        const baseBlock = baseSeg[i] as Block;
        const currentBlock = currentSeg[i] as Block;
        const yourBlock = yourSeg[i] as Block;
        if (keyOf(currentBlock) === keyOf(yourBlock)) out.push(currentBlock);
        else if (keyOf(currentBlock) === keyOf(baseBlock)) out.push(yourBlock);
        else if (keyOf(yourBlock) === keyOf(baseBlock)) out.push(currentBlock);
        else {
          conflictBlocks += 1;
          out.push(conflictPanel([currentBlock], [yourBlock]));
        }
      }
      return out;
    }
    conflictBlocks += 1;
    return [conflictPanel(currentSeg, yourSeg)];
  };

  for (const anchor of anchors) {
    const currentAt = currentMatches.get(anchor) as number;
    const yourAt = yourMatches.get(anchor) as number;
    out.push(
      ...mergeSegment(
        baseBlocks.slice(prevBase + 1, anchor),
        currentBlocks.slice(prevCurrent + 1, currentAt),
        yourBlocks.slice(prevYours + 1, yourAt),
      ),
    );
    out.push(baseBlocks[anchor] as Block);
    prevBase = anchor;
    prevCurrent = currentAt;
    prevYours = yourAt;
  }
  out.push(...mergeSegment(baseBlocks.slice(prevBase + 1), currentBlocks.slice(prevCurrent + 1), yourBlocks.slice(prevYours + 1)));

  return { doc: { type: "doc", content: out }, conflictBlocks };
}
