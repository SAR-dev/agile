import { expect, test } from "playwright/test";

/**
 * Regression guard for the Wave 0 showcase sections (see
 * docs/management-features.md): at phone and desktop widths the page must not
 * scroll horizontally, and no Wave 0 section may contain an element wider
 * than the section itself (descendants inside an overflow-x container are
 * allowed — they scroll within their own box).
 */
async function expectNoOverflow(page: import("playwright/test").Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/showcase");
  await page
    .getByRole("heading", { name: /Wave 0/ })
    .first()
    .waitFor();

  const report = await page.evaluate(() => {
    const doc = document.documentElement;
    const offenders: string[] = [];
    const sections = [...document.querySelectorAll("[data-showcase-section]")].filter((s) =>
      (s.querySelector("h2")?.textContent ?? "").startsWith("Wave 0"),
    );
    const insideOverflowX = (el: Element) => {
      let node: HTMLElement | null = el.parentElement;
      while (node && node !== document.body) {
        const ox = getComputedStyle(node).overflowX;
        if (ox === "auto" || ox === "scroll") return true;
        node = node.parentElement;
      }
      return false;
    };
    for (const section of sections) {
      const sr = section.getBoundingClientRect();
      for (const el of section.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > sr.right + 1 && !insideOverflowX(el)) {
          offenders.push(
            `${el.tagName}[data-slot=${el.getAttribute("data-slot") ?? ""}] right=${Math.round(r.right)} sectionRight=${Math.round(sr.right)}`,
          );
          break;
        }
      }
    }
    return { pageOverflow: doc.scrollWidth - doc.clientWidth, offenders };
  });

  expect(report.pageOverflow, `horizontal page scroll at ${width}px`).toBeLessThanOrEqual(0);
  expect(report.offenders, `Wave 0 elements wider than their section at ${width}px`).toEqual([]);
}

test("showcase has no horizontal overflow at 360px", async ({ page }) => {
  await expectNoOverflow(page, 360);
});

test("showcase has no horizontal overflow at 1440px", async ({ page }) => {
  await expectNoOverflow(page, 1440);
});
