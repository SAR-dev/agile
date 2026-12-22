import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { chromium } from "playwright";
import { db } from "./db/index";
import { loginCodes, users } from "./db/schema/identity";
import { codeHash, newToken, sha256Hex } from "./lib/auth/crypto";
import { now } from "./lib/time";

/** One-off check of the draw.io insert/save flow; screenshots land in /tmp/opencode. */
const BASE = "http://localhost:4001";
const EMAIL = "owner@example.test";
const CODE = "424242";
const SHOT = (name: string) => path.join("/tmp/opencode", `diag-${name}.png`);

async function prepareCode() {
  const [owner] = await db.select().from(users).where(eq(users.email, EMAIL)).limit(1);
  if (!owner) throw new Error(`Seed user ${EMAIL} is missing`);
  await db
    .update(loginCodes)
    .set({ usedAt: now() })
    .where(and(eq(loginCodes.email, EMAIL), isNull(loginCodes.usedAt)));
  await db.insert(loginCodes).values({
    email: EMAIL,
    codeHash: codeHash(EMAIL, CODE),
    tokenHash: sha256Hex(newToken()),
    expiresAt: new Date(now().getTime() + 10 * 60 * 1000),
    createdAt: now(),
  });
}

async function main() {
  await prepareCode();
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const resp = await context.request.post(`${BASE}/api/auth/verify-code`, {
    data: { email: EMAIL, code: CODE },
    headers: { Origin: BASE },
  });
  if (!resp.ok()) throw new Error(await resp.text());
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.text().startsWith("[msg]")) console.log(msg.text().slice(0, 220));
  });
  await page.addInitScript(() => {
    window.addEventListener("message", (event) => {
      const data = typeof event.data === "string" ? event.data : "";
      if (event.origin.includes("8081")) console.log(`[msg] from ${event.origin}: ${data.slice(0, 160)}`);
    });
  });
  const title = `Diagram check ${Date.now()}`;

  // --- open a new page in the editor
  await page.goto(`${BASE}/w/demo/wiki/DOCS`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Create page" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create a page" });
  await dialog.getByLabel("Name").fill(title);
  await dialog.getByRole("button", { name: "Create page" }).click();
  await page.waitForURL(/\/edit$/);
  await page.waitForLoadState("networkidle");
  const editUrl = page.url();
  console.log("1. editor:", editUrl);

  // --- insert a diagram through the slash menu
  await page.locator(".ProseMirror").click();
  await page.keyboard.type("/diagram");
  await page.getByRole("option", { name: /Diagram/i }).waitFor({ timeout: 15000 });
  await page.keyboard.press("Enter");

  // --- draw a shape inside draw.io
  const frameEl = page.locator('iframe[src*="8081"]').first();
  await frameEl.waitFor({ timeout: 30000 });
  let frame = page.frames().find((f) => f.url().includes("8081"));
  for (let i = 0; !frame && i < 30; i++) {
    await page.waitForTimeout(500);
    frame = page.frames().find((f) => f.url().includes("8081"));
  }
  if (!frame) throw new Error("draw.io frame missing");
  // Shape panel entry, then a click on the canvas to place it.
  const saveButton = page.getByRole("dialog").getByRole("button", { name: "Save diagram", exact: true });
  await saveButton.waitFor({ timeout: 30000 });
  await page.waitForFunction(() => true);
  for (let i = 0; i < 40; i++) {
    if (!(await saveButton.isDisabled())) break;
    await page.waitForTimeout(1000);
  }
  console.log("2. save button enabled after wait:", !(await saveButton.isDisabled()));
  await page.screenshot({ path: SHOT("2-frame-loaded") });
  const canvas = frame.locator(".geDiagramContainer");
  await canvas.waitFor({ timeout: 30000 });
  // Put a real vertex into draw.io's own graph model (the same model its UI edits).
  // Double-click creates a vertex with text editing; commit by clicking away.
  await canvas.dblclick({ position: { x: 320, y: 220 } });
  await page.waitForTimeout(600);
  await page.keyboard.type("Saved through draw.io");
  await page.waitForTimeout(300);
  await canvas.click({ position: { x: 640, y: 520 } });
  await page.waitForTimeout(1200);
  const vertices = await frame.locator(".geDiagramContainer g[data-cell-id]").count();
  console.log("vertices on canvas:", vertices);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: SHOT("3-shape-drawn") });
  console.log("2. drew a shape inside draw.io");

  // --- save from the app dialog (draw.io replies with xml + image, the app uploads it)
  await page.getByRole("dialog").getByRole("button", { name: "Save diagram", exact: true }).click();
  await page.waitForTimeout(25000);
  console.log("2b. toasts after save:", JSON.stringify(await page.locator("[data-sonner-toast]").allTextContents()));
  console.log(
    "2c. dialog still open:",
    await page
      .getByRole("dialog")
      .isVisible()
      .catch(() => false),
  );
  console.log(
    "2d. phase text:",
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Save|Saving/ })
      .first()
      .textContent()
      .catch(() => "?"),
  );
  await page.screenshot({ path: SHOT("4-after-save-click") });
  await page
    .getByRole("dialog")
    .waitFor({ state: "hidden", timeout: 30000 })
    .catch(() => {});
  const node = page.locator('[data-slot="diagram-block"] img').first();
  await node.waitFor({ timeout: 30000 });
  const src = await node.getAttribute("src");
  console.log("3. saved; img src:", src);
  const fileResponse = await context.request.get(new URL(src as string, BASE).toString());
  console.log(
    "4. stored file:",
    fileResponse.status(),
    fileResponse.headers()["content-type"],
    (await fileResponse.body()).length,
    "bytes",
  );
  await page.screenshot({ path: SHOT("4-saved-in-editor") });

  // --- publish, then reload and confirm the diagram is still there
  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/edit"), { timeout: 20000 });
  const viewUrl = page.url();
  await page.reload({ waitUntil: "networkidle" });
  const viewImg = page.locator('[data-slot="diagram-block"] img').first();
  await viewImg.waitFor({ timeout: 15000 });
  const viewSrc = await viewImg.getAttribute("src");
  console.log("5. published:", viewUrl);
  console.log("6. after reload, diagram img src:", viewSrc, "-> same attachment:", viewSrc === src);
  await page.screenshot({ path: SHOT("5-view-after-reload") });

  // --- the attachment row really exists in the database
  const rows = await db.execute(
    // biome-ignore lint/suspicious/noExplicitAny: raw driver result
    `select filename, mime_type, size_bytes from attachments where deleted_at is null and filename ilike '%diagram%' order by created_at desc limit 3` as unknown as any,
  );
  console.log("7. recent diagram attachment rows:", JSON.stringify(rows.rows ?? rows, null, 1));

  const ok = src === viewSrc && fileResponse.status() === 200;
  console.log(ok ? "RESULT: PASS - the diagram was saved and survives publish + reload" : "RESULT: FAIL");
  await browser.close();
  process.exitCode = ok ? 0 : 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
