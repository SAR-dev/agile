// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_DOCS_CAP, appDocSections, selectAppDocs } from "@/lib/ai/app-docs";
import { renderDocMarkdown } from "@/lib/docs/render";
import { readDoc } from "@/lib/docs/site";

const titles = (docs: string) => [...docs.matchAll(/^## (.+)\nSource: /gm)].map((match) => match[1]);
const ask = (question: string, locale: "en" | "ja" = "en") => selectAppDocs({ questions: [question], locale });

describe("app documentation for the AI chat", () => {
  it.each([
    ["How do I add a status?", "Workspace configuration (owners) — Statuses and types"],
    ["Why can't I move a blocked ticket to Done?", "Why can't I move a blocked ticket to Done?"],
    ["Why can't I start a sprint?", "Why can't I start a sprint?"],
    ["How do I invite someone?", "Workspace configuration (owners) — Members and invites"],
    ["How do I create an API token?", "Workspace configuration (owners) — API tokens"],
    ["How do I get access to a restricted project?", "How do I get access to a restricted project?"],
    ["What happens when two people publish edits to the same page?", "What happens when two people publish edits to the same page?"],
  ])("finds the section that answers %s", (question, title) => {
    expect(titles(ask(question))).toContain(title);
  });

  it.each([
    ["ステータスを追加するにはどうすればいいですか？", "ワークスペース設定（オーナー向け） — ステータスとタイプ"],
    ["ブロックされたチケットを完了にできないのはなぜですか？", "Why can't I move a blocked ticket to Done?"],
    ["スプリントを開始できるのは誰ですか？", "Why can't I start a sprint?"],
    ["How do I archive a ticket?", "チケットの扱い — アーカイブ"],
  ])("serves a Japanese user asking %s", (question, title) => {
    expect(titles(ask(question, "ja"))).toContain(title);
  });

  it("sends nothing for small talk and unrelated questions", () => {
    for (const question of ["hi", "Why is the sky blue?", "Summarise ENG-1", "Write a python function to reverse a string"]) {
      expect(ask(question)).toBe("");
    }
    expect(ask("こんにちは", "ja")).toBe("");
  });

  it("falls back to the previous question for a follow-up that matches nothing", () => {
    const docs = selectAppDocs({ questions: ["And who else?", "Who can start a sprint?"], locale: "en" });
    expect(titles(docs)).toContain("Why can't I start a sprint?");
  });

  it("keeps to its share of the context and sends no source comments or demo paths", () => {
    const docs = ask("How do I move, archive, clone and bulk edit tickets in a sprint?");
    expect(docs.length).toBeGreaterThan(0);
    expect(docs.length).toBeLessThanOrEqual(APP_DOCS_CAP);
    for (const locale of ["en", "ja"] as const) {
      for (const section of appDocSections(locale)) {
        expect(section.body).not.toMatch(/<!--|\/w\/demo|!\[/);
        // Leaves room for the heading and link, so no section is too long to ever be sent.
        expect(section.body.length, section.title).toBeLessThan(APP_DOCS_CAP - 300);
      }
    }
  });

  it.each(["en", "ja"] as const)("links every %s section to a heading of the user guide", (locale) => {
    const html = renderDocMarkdown(readDoc("user-guide", locale)?.markdown ?? "");
    for (const section of appDocSections(locale)) {
      const [page, anchor] = section.href.split("#");
      expect(page).toBe("/docs/user-guide");
      expect(html, section.title).toContain(`id="${anchor}"`);
    }
  });

  it("names source files that exist in the behavior reference", () => {
    const reference = readFileSync(path.join(process.cwd(), "docs", "behavior-reference.md"), "utf8");
    const files = [...reference.matchAll(/<!-- source: (.+?) -->/g)].flatMap((match) => (match[1] ?? "").split(", "));
    for (const file of files) expect(() => readFileSync(path.join(process.cwd(), file)), file).not.toThrow();
  });
});
