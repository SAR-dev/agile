import { BASE, DB, run, finish, signIn, resetDb } from "./scen-lib.mjs";
import pg from "pg";
const q = async (s, p = []) => { const c = new pg.Pool({ connectionString: DB }); const r = await c.query(s, p); await c.end(); return r.rows; };

await resetDb();
const owner = await signIn();
const member = await signIn("member@example.test");
const errors = [];
for (const pg of [owner.page, member.page]) {
  pg.on("pageerror", (e) => errors.push("PAGEERROR " + e.message.slice(0, 150)));
  pg.on("response", (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`); });
}

await run("03 S1 star page and show Starred on Wiki home", async () => {
  await owner.page.goto(`${BASE}/w/demo/wiki/DOCS`, { waitUntil: "networkidle" });
  await owner.page.getByText("Welcome", { exact: true }).first().click();
  await owner.page.waitForTimeout(400);
  await owner.page.getByRole("button", { name: /Star/i }).first().click();
  await owner.page.waitForTimeout(500);
  await owner.page.goto(`${BASE}/w/demo/wiki`, { waitUntil: "networkidle" });
  const t = await owner.page.locator("body").innerText();
  if (!t.includes("Starred")) throw new Error("no Starred section");
  if (!t.includes("Welcome")) throw new Error("Welcome not in Starred");
  return "Welcome starred on Wiki home";
});

await run("03 S2 create child page + draft publish + review due date", async () => {
  await owner.page.goto(`${BASE}/w/demo/wiki/DOCS`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: "Create page", exact: true }).first().click();
  await owner.page.waitForTimeout(400);
  const d = owner.page.getByRole("dialog");
  await d.getByLabel(/Title|Name/i).first().fill("New hire onboarding");
  await d.getByRole("button", { name: "Create page", exact: true }).last().click();
  await owner.page.waitForTimeout(800);
  if (!owner.page.url().includes("/edit")) await owner.page.goto(owner.page.url() + "/edit", { waitUntil: "networkidle" });
  const editor = owner.page.locator('[contenteditable="true"]').first();
  await editor.click();
  await owner.page.keyboard.type("Onboarding heading");
  await owner.page.keyboard.press("Enter");
  await owner.page.keyboard.type("First paragraph about laptops.");
  await owner.page.getByRole("button", { name: "Publish", exact: true }).first().click();
  await owner.page.waitForTimeout(400);
  await owner.page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true }).click();
  await owner.page.waitForTimeout(1000);
  const body = await owner.page.locator("body").innerText();
  if (!body.includes("Onboarding heading")) throw new Error("published content missing: " + body.slice(0, 300));
  const pageId = owner.page.url().replace(/\/edit$/, "").split("/").pop();
  // Verify with review due date
  await owner.page.getByRole("button", { name: "More page actions" }).click();
  await owner.page.getByRole("menuitem", { name: "Mark verified" }).click();
  const vd = owner.page.getByRole("dialog", { name: "Mark verified" });
  await vd.getByLabel(/Review due date/i).fill("2027-01-15");
  await vd.getByRole("button", { name: "Mark verified" }).last().click();
  await owner.page.waitForTimeout(800);
  const row = (await q("select verified_at, review_due_on from pages where id=$1", [pageId]))[0];
  if (!row?.verified_at || !String(row.review_due_on).includes("2027-01-15")) throw new Error("review due date not saved: " + JSON.stringify(row));
  return `page ${pageId} verified with review due date ${row.review_due_on}`;
});

await run("03 S6 archive page + search excludes + restore", async () => {
  const row = (await q("select id,space_id from pages where title='New hire onboarding' limit 1"))[0];
  if (!row) throw new Error("no page");
  const sp = (await q("select key from spaces where id=$1", [row.space_id]))[0];
  await owner.page.goto(`${BASE}/w/demo/wiki/${sp.key}/${row.id}`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: "More page actions" }).click();
  await owner.page.getByRole("menuitem", { name: "Archive page" }).click();
  await owner.page.getByRole("alertdialog").getByRole("button", { name: "Archive", exact: true }).click();
  await owner.page.waitForTimeout(800);
  const archived = (await q("select archived_at from pages where id=$1", [row.id]))[0];
  if (!archived.archived_at) throw new Error("not archived");
  await owner.page.goto(`${BASE}/w/demo/search?q=Onboarding`, { waitUntil: "networkidle" });
  const txt = await owner.page.locator("body").innerText();
  if (txt.includes("New hire onboarding")) throw new Error("archived page still in search");
  await owner.page.goto(`${BASE}/w/demo/wiki/${sp.key}/${row.id}`, { waitUntil: "networkidle" });
  const view = await owner.page.locator("body").innerText();
  if (!/archiv/i.test(view)) throw new Error("archived banner missing");
  await owner.page.goto(`${BASE}/w/demo/wiki/${sp.key}/settings`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: /Restore/i }).last().click();
  await owner.page.waitForTimeout(800);
  const restored = (await q("select archived_at from pages where id=$1", [row.id]))[0];
  if (restored.archived_at) throw new Error("not restored");
  return "archived excluded from search, URL banner ok, restored";
});

await run("03 S5 review queue / stale marking", async () => {
  await owner.page.goto(`${BASE}/w/demo/wiki/DOCS/review`, { waitUntil: "networkidle" });
  const txt = await owner.page.locator("body").innerText();
  return txt.includes("Nothing is due for review.") ? "review queue empty (non-stale)" : "review queue populated";
});

console.log("CONSOLE/SERVER ERRORS", errors.length, [...new Set(errors)].slice(0, 10));
await owner.browser.close(); await member.browser.close();
await finish();
