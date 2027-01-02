import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";
import type { Locale } from "@/i18n/config";
import { headingSlug } from "@/lib/docs/render";
import { env } from "@/lib/env";

/**
 * The app's own documentation for the AI chat: the user guide ("how do I") and
 * the behavior reference ("why can't I"), split into sections and matched to
 * the question by keyword. The files are read from docs/, so next.config.ts
 * must trace them into the standalone build for the chat route.
 */

/** Fixed share of the chat's 16,000-character context. Unused when nothing matches. */
export const APP_DOCS_CAP = 4_000;

export type DocSection = {
  source: "guide" | "reference";
  title: string;
  /** Path under the app, to the user guide section that covers this one. */
  href: string;
  body: string;
  /** The behavior reference's "Also called" words. */
  aliases: string;
};

// The behavior reference has no page of its own, so each topic points at the guide section about it.
const TOPIC_ANCHORS: Record<string, Record<Locale, string>> = {
  Tickets: { en: "working-with-tickets", ja: "チケットの扱い" },
  Sprints: { en: "boards-backlog-and-sprints", ja: "ボードバックログスプリント" },
  "Roles and permissions": { en: "roles-and-permissions", ja: "役割と権限" },
  Wiki: { en: "wiki", ja: "wiki" },
  Notifications: { en: "personal-planning", ja: "個人向け計画" },
  "Day plan": { en: "personal-planning", ja: "個人向け計画" },
  Search: { en: "finding-your-way-around", ja: "画面の見方" },
  "Integrations and Git sync": { en: "12-integrations-storage-and-ai-owners", ja: "12-連携ストレージaiオーナー向け" },
  Navigation: { en: "finding-your-way-around", ja: "画面の見方" },
};

// The reference is English only, so these let a Japanese question find its entries. Read the other way,
// they let a Japanese user who types in English find the Japanese guide.
const JA_TERMS: [string, string][] = [
  ["チケット", "ticket"],
  ["課題", "ticket"],
  ["ステータス", "status"],
  ["状態", "status"],
  ["スプリント", "sprint"],
  ["ブロック", "blocked blocker"],
  ["アーカイブ", "archive"],
  ["削除", "delete archive"],
  ["復元", "restore"],
  ["担当", "assignee assigned"],
  ["割り当て", "assign"],
  ["移動", "move"],
  ["一括", "bulk"],
  ["複製", "clone"],
  ["コピー", "clone copy"],
  ["リンク", "link"],
  ["コメント", "comment"],
  ["権限", "permission role"],
  ["役割", "role"],
  ["オーナー", "owner"],
  ["リード", "lead"],
  ["閲覧者", "viewer"],
  ["メンバー", "member"],
  ["プロジェクト", "project"],
  ["ワークスペース", "workspace"],
  ["制限", "restricted"],
  ["アクセス", "access"],
  ["招待", "invite"],
  ["トークン", "token"],
  ["自動化", "automation"],
  ["会議", "meeting"],
  ["ミーティング", "meeting"],
  ["ウィキ", "wiki"],
  ["ページ", "page"],
  ["スペース", "space"],
  ["下書き", "draft"],
  ["公開", "publish"],
  ["バージョン", "version"],
  ["通知", "notification notified"],
  ["メンション", "mention"],
  ["ウォッチ", "watch"],
  ["ダイジェスト", "digest"],
  ["開始", "start"],
  ["完了", "complete completed done"],
];

const STOP_WORDS = new Set(
  "a about am an and are as at be been but by can cannot could did do does doing for from get gets had happen happens has have how i if in into is it its me my need not of on or our please should so than that the their them then there these this those to use using want was way we what when where which who why will with would write you your help someone else also anyone anything".split(
    " ",
  ),
);
const JA_STOP_WORDS = new Set(["方法", "場合", "とき", "こと", "もの", "どう", "どこ", "なぜ", "いつ", "できる", "する"]);
const HIRAGANA_ONLY = /^[\u3040-\u309f]+$/;
const segmenter = new Intl.Segmenter("ja", { granularity: "word" });

/** Crude English stemming, applied alike to questions and documents. */
function stem(word: string): string {
  // The generic rules below would strip "status" to "statu" but "statuses" to
  // "status", so the two spellings of the same word would never match.
  if (word === "status" || word === "statuses") return "status";
  if (!/^[a-z]+$/.test(word) || word.length < 4) return word;
  return word
    .replace(/(?<=.{3})ation(?=s?$)/, "")
    .replace(/(?:ing|ed)$/, "")
    .replace(/ies$/, "y")
    .replace(/(?<!s)s$/, "")
    .replace(/(?:es|e)$/, "");
}

function tokens(text: string): Set<string> {
  const found = new Set<string>();
  for (const part of segmenter.segment(text.normalize("NFKC").toLowerCase())) {
    if (!part.isWordLike) continue;
    // "ticket's" and "DEMO-1" style pieces are matched on their letters.
    for (const word of part.segment.split(/['’._-]/)) {
      if (word.length < 2 || STOP_WORDS.has(word) || JA_STOP_WORDS.has(word) || HIRAGANA_ONLY.test(word)) continue;
      found.add(stem(word));
    }
  }
  return found;
}

/** Drops what only makes sense on the rendered page, and the tutorial's demo names. */
function cleanBody(lines: string[]): string {
  return (
    lines
      // Images and their captions, the table of contents, and the page map.
      .filter((line) => !/^\s*!\[|^\*[^*].*\*$|^\s*[-*] \[[^\]]*\]\(#|^\|\s*(?:`\/|Page \||ページ \||---)/.test(line))
      .join("\n")
      .replace(/<!--[\s\S]*?-->/g, "")
      // Relative links would be broken in a chat reply.
      .replace(/\[([^\]]+)\]\((?!https?:)[^)]*\)/g, "$1")
      .replace(/\/w\/demo/g, "/w/<workspace>")
      .replace(/\/(p|wiki)\/(?:DEMO|DOCS)\b/g, "/$1/<KEY>")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

/** One section per `##` or `###` heading; `topic` is the `##` it sits under. */
function splitSections(markdown: string): { topic: string; title: string; lines: string[] }[] {
  const sections: { topic: string; title: string; lines: string[] }[] = [];
  let topic = "";
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const heading = /^(##|###) (.+)$/.exec(line);
    if (heading) {
      const title = (heading[2] ?? "").trim();
      if (heading[1] === "##") topic = title;
      sections.push({ topic, title, lines: [] });
    } else {
      sections.at(-1)?.lines.push(line);
    }
  }
  return sections;
}

const LABELLED_BULLET = /^- \*\*(.+?)\*\*/;

/**
 * The guide answers many "how do I" questions in one labelled bullet of a long
 * section, so each such bullet is matched and sent on its own.
 */
function splitBullets(title: string, body: string): { title: string; body: string }[] {
  const rest: string[] = [];
  const bullets: { title: string; lines: string[] }[] = [];
  let open: string[] | null = null;
  for (const line of body.split("\n")) {
    const label = LABELLED_BULLET.exec(line)?.[1];
    if (label) {
      open = [line];
      bullets.push({ title: `${title} — ${label.replace(/[:：.。]$/, "")}`, lines: open });
    } else if (open && /^\s+\S/.test(line)) {
      open.push(line);
    } else {
      open = null;
      rest.push(line);
    }
  }
  const remainder = rest.join("\n").trim();
  return [
    ...(remainder ? [{ title, body: remainder }] : []),
    ...bullets.map((bullet) => ({ title: bullet.title, body: bullet.lines.join("\n") })),
  ];
}

export function parseGuide(markdown: string): DocSection[] {
  return splitSections(markdown).flatMap(({ title, lines }) => {
    const body = cleanBody(lines);
    if (!body) return [];
    const href = `/docs/user-guide#${headingSlug(title)}`;
    return splitBullets(title, body).map((part) => ({ source: "guide" as const, href, aliases: "", ...part }));
  });
}

export function parseReference(markdown: string, locale: Locale): DocSection[] {
  return splitSections(markdown).flatMap(({ topic, title, lines }) => {
    const body = cleanBody(lines);
    const anchor = TOPIC_ANCHORS[topic]?.[locale];
    if (!body) return [];
    const aliases = /^\*\*Also called:\*\*(.*)$/m.exec(body)?.[1] ?? "";
    return [{ source: "reference" as const, title, href: `/docs/user-guide${anchor ? `#${anchor}` : ""}`, body, aliases }];
  });
}

type IndexedSection = DocSection & { titleTokens: Set<string>; aliasTokens: Set<string>; bodyTokens: Set<string> };

const indexes = new Map<Locale, IndexedSection[]>();

function readDocFile(...parts: string[]): string {
  return readFileSync(path.join(process.cwd(), "docs", ...parts), "utf8");
}

export function appDocSections(locale: Locale): DocSection[] {
  return index(locale);
}

function index(locale: Locale): IndexedSection[] {
  const cached = indexes.get(locale);
  if (cached) return cached;
  const guide = locale === "ja" ? readDocFile("ja", "user-guide.md") : readDocFile("user-guide.md");
  const sections = [...parseGuide(guide), ...parseReference(readDocFile("behavior-reference.md"), locale)].map((section) => ({
    ...section,
    titleTokens: tokens(section.title),
    aliasTokens: tokens(section.aliases),
    bodyTokens: tokens(section.body),
  }));
  indexes.set(locale, sections);
  return sections;
}

const MIN_SCORE = 3;
/** "How do I" is the commonest question, and the guide is what answers it. */
const GUIDE_BOOST = 1.3;
/** A section must score at least this share of the best one. */
const RELATIVE_SCORE = 0.5;
const MAX_SECTIONS = 4;

function queryTokens(question: string, locale: Locale): Set<string> {
  const query = tokens(question);
  const asked = new Set(query);
  for (const [japanese, english] of JA_TERMS) {
    const englishTokens = [...tokens(english)];
    if (question.includes(japanese)) for (const token of englishTokens) query.add(token);
    else if (locale === "ja" && englishTokens.some((token) => asked.has(token))) {
      for (const token of tokens(japanese)) query.add(token);
    }
  }
  return query;
}

function rank(query: Set<string>, sections: IndexedSection[]): IndexedSection[] {
  const weights = [...query].map((token) => {
    const count = sections.filter((s) => s.bodyTokens.has(token) || s.titleTokens.has(token)).length;
    return { token, weight: count === 0 ? 0 : Math.log(1 + sections.length / count) };
  });
  const scored = sections
    .map((section) => {
      let score = 0;
      let named = false;
      let hits = 0;
      let rarest = 0;
      for (const { token, weight } of weights) {
        const inTitle = section.titleTokens.has(token);
        const inAliases = section.aliasTokens.has(token);
        named ||= inTitle || inAliases;
        const inBody = section.bodyTokens.has(token);
        if (inTitle || inBody) {
          hits += 1;
          rarest = Math.max(rarest, weight);
        }
        score += weight * (inTitle ? 3 : inAliases ? 2 : inBody ? 1 : 0);
      }
      // One common word somewhere in the body says nothing about the question.
      const relevant = named || hits > 1 || rarest >= MIN_SCORE;
      return { section, score: relevant ? score * (section.source === "guide" ? GUIDE_BOOST : 1) : 0 };
    })
    .filter(({ score }) => score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score);

  const top = scored[0]?.score ?? 0;
  const close = scored.filter(({ score }) => score >= top * RELATIVE_SCORE).map(({ section }) => section);
  // Steps and rules answer different halves of a question, so the best of each goes first.
  const best = [scored.find((s) => s.section.source === "guide"), scored.find((s) => s.section.source === "reference")];
  return [...new Set([...best.flatMap((s) => (s ? [s.section] : [])), ...close])];
}

function formatSection(section: DocSection): string {
  const source = section.source === "guide" ? "User guide" : "Behavior reference";
  const link = new URL(encodeURI(section.href), env.APP_URL).toString();
  return `## ${section.title}\nSource: ${source}\nLink: ${link}\n${section.body}`;
}

/**
 * The documentation sections that match the question, as whole sections within
 * `cap` characters. Empty when none match. `questions` is newest first: an
 * earlier one is used only when the newer ones match nothing ("who can do that?").
 */
export function selectAppDocs(input: { questions: string[]; locale: Locale; cap?: number }): string {
  const cap = input.cap ?? APP_DOCS_CAP;
  const sections = index(input.locale);
  for (const question of input.questions.slice(0, 2)) {
    const picked: string[] = [];
    let used = 0;
    for (const section of rank(queryTokens(question, input.locale), sections)) {
      if (picked.length >= MAX_SECTIONS) break;
      const text = formatSection(section);
      const cost = text.length + (picked.length ? 2 : 0);
      if (used + cost > cap) continue;
      picked.push(text);
      used += cost;
    }
    if (picked.length) return picked.join("\n\n");
  }
  return "";
}
