// @vitest-environment jsdom
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

afterEach(() => cleanup());

/** Every landing string with its dotted key. */
function strings(node: object, prefix = ""): [string, string][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === "string" ? [[`${prefix}${key}`, value] as [string, string]] : strings(value, `${prefix}${key}.`),
  );
}

describe("landing highlights", () => {
  const marks = (value: string) => value.match(/<mark>/g)?.length ?? 0;
  const japanese = new Map(strings(ja.landing));

  it("are balanced, match across languages and stay out of headings", () => {
    for (const [key, value] of strings(en.landing)) {
      const other = japanese.get(key) ?? "";
      expect(value.match(/<\/mark>/g)?.length ?? 0, key).toBe(marks(value));
      expect(marks(other), key).toBe(marks(value));
      if (/(^|\.)title$|^gitWikiTitle$|^tryEditorTitle$/.test(key)) expect(marks(value), key).toBe(0);
    }
  });
});
