import { expect, test } from "playwright/test";

/**
 * Social previews: every page carries Open Graph and Twitter card tags, and the
 * image they point at is served by our own origin as a real PNG.
 */
test("pages expose Open Graph and Twitter card tags with our own image", async ({ page, request, baseURL }) => {
  const origin = baseURL ?? "http://localhost:4000";
  await page.goto("/login");

  const ogImage = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(ogImage).toBeTruthy();
  expect(ogImage?.startsWith(origin)).toBe(true);

  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /.+/);
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", /.+/);
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "website");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");

  const image = await request.get(ogImage as string);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
  const body = await image.body();
  expect(body.length).toBeGreaterThan(1_000);
  // PNG magic bytes.
  expect(Array.from(body.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
});
