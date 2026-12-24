import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { brandColorCss } from "@/lib/branding";

const css = readFileSync(path.resolve("app/globals.css"), "utf8");

function block(name: string): string {
  const start = css.indexOf(name);
  if (start < 0) throw new Error(`Missing ${name} in app/globals.css`);
  let depth = 0;
  let i = css.indexOf("{", start);
  for (; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed block ${name}`);
}

function vars(source: string): Map<string, string> {
  return new Map([...source.matchAll(/^\s*(--[a-z0-9-]+):\s*([^;]+);/gm)].map((m) => [m[1] ?? "", m[2] ?? ""]));
}

const root = vars(block(":root {"));
const dark = vars(block(':root[data-theme="dark"]'));
const system = vars(block(':root[data-theme="system"]'));

function luminance(hex: string): number {
  const rgb = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const linear = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (linear[0] ?? 0) + 0.7152 * (linear[1] ?? 0) + 0.0722 * (linear[2] ?? 0);
}

function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe("dark theme tokens", () => {
  it("defines a light and dark constant for every active colour token", () => {
    const active = [...root.keys()].filter(
      (k) => !k.startsWith("--light-") && !k.startsWith("--dark-") && k !== "--banner-height" && k !== "--radius",
    );
    expect(active.length).toBeGreaterThan(60);
    for (const key of active) {
      expect(root.get(key)).toBe(`var(--light-${key.slice(2)})`);
      expect(root.has(`--light-${key.slice(2)}`)).toBe(true);
      expect(root.has(`--dark-${key.slice(2)}`)).toBe(true);
    }
  });

  it("keeps the explicit Dark and System blocks identical", () => {
    const normalise = (source: string) =>
      source
        .replaceAll('data-theme="dark"', 'data-theme="system"')
        .split("\n")
        .map((line) => line.trim())
        .join("\n");
    expect(normalise(block(':root[data-theme="dark"]'))).toBe(normalise(block(':root[data-theme="system"]')));
    expect(dark.size).toBe(system.size);
    for (const [key, value] of dark) expect(system.get(key)).toBe(value);
  });

  it("maps every active token in both dark blocks", () => {
    const active = [...root.keys()].filter(
      (k) => !k.startsWith("--light-") && !k.startsWith("--dark-") && k !== "--banner-height" && k !== "--radius",
    );
    expect([...dark.keys()].sort()).toEqual(active.sort());
  });

  it("keeps main text pairs above WCAG AA", () => {
    const d = (name: string) => {
      const value = root.get(`--dark-${name}`);
      expect(value).toMatch(/^#[0-9a-f]{6}$/);
      return value as string;
    };
    expect(contrast(d("foreground"), d("background"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(d("foreground"), d("card"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(d("muted-foreground"), d("muted"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(d("primary-foreground"), d("primary"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(d("destructive-foreground"), d("destructive"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(d("foreground"), d("highlight"))).toBeGreaterThanOrEqual(4.5);
  });

  it("emits dark-aware branding rules that outrank the light override", () => {
    const branded = brandColorCss("#2563eb", "dark");
    expect(branded).toContain("html:root{");
    expect(branded).toContain('html:root[data-theme="dark"]{');
    expect(branded).toContain('html:root[data-theme="system"]{');
    expect(branded).toContain("--primary-foreground:");
    expect(branded).toContain("@media print{");
  });
});
