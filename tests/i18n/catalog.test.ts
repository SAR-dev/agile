import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

type Catalog = { [key: string]: string | Catalog };

function flatten(catalog: Catalog, prefix = ""): Map<string, string> {
  const flat = new Map<string, string>();
  for (const [key, value] of Object.entries(catalog)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") flat.set(path, value);
    else for (const [nested, text] of flatten(value, path)) flat.set(nested, text);
  }
  return flat;
}

function placeholders(message: string): string[] {
  return [...message.matchAll(/\{([a-zA-Z0-9_]+)[,}]/g)].map((match) => match[1] ?? "").sort();
}

const enFlat = flatten(en as Catalog);
const jaFlat = flatten(ja as Catalog);

describe("message catalogs", () => {
  it("have exactly the same keys", () => {
    expect([...jaFlat.keys()].sort()).toEqual([...enFlat.keys()].sort());
  });

  it("keep the same ICU placeholders per key", () => {
    for (const [key, message] of enFlat) {
      expect(placeholders(jaFlat.get(key) ?? ""), key).toEqual(placeholders(message));
    }
  });

  it("have no empty messages", () => {
    for (const [key, message] of [...enFlat, ...jaFlat]) {
      expect(message.trim(), key).not.toBe("");
    }
  });

  it("use plural categories valid for the locale", () => {
    // Japanese has a single plural category ("other"); English also has "one".
    for (const [key, message] of jaFlat) {
      expect(message, key).not.toMatch(/\bone\s*\{/);
    }
  });
});
