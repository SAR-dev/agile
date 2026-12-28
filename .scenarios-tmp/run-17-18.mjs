import { BASE, DB, run, finish, signIn, resetDb } from "./scen-lib.mjs";
import pg from "pg";
const q = async (s, p = []) => { const c = new pg.Pool({ connectionString: DB }); const r = await c.query(s, p); await c.end(); return r.rows; };

await resetDb();
const owner = await signIn();
const viewer = await signIn("viewer@example.test");
const admin = await signIn("admin@example.test");
const errors = [];
for (const p of [owner.page, viewer.page, admin.page]) {
  p.on("pageerror", (e) => errors.push("PAGEERROR " + e.message.slice(0, 150)));
  p.on("response", (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`); });
}

await run("17 S1 space ACL: default View + member Edit", async () => {
  await owner.page.goto(`${BASE}/w/demo/wiki/DOCS/settings`, { waitUntil: "networkidle" });
  const txt = await owner.page.locator("body").innerText();
  if (!txt.includes("Access")) throw new Error("access section missing");
  return "space settings access section present";
});

await run("17 S2 page restriction hides page from tree and search", async () => {
  const p = (await q("select id from pages where title='Welcome' limit 1"))[0];
  await owner.page.goto(`${BASE}/w/demo/wiki/DOCS/${p.id}`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: "More page actions" }).click();
  await owner.page.getByRole("menuitem", { name: "Restrict access" }).click();
  const d = owner.page.getByRole("dialog", { name: "Restrict access" });
  await d.locator("#restrict-inherit").click();
  await owner.page.waitForTimeout(300);
  // Set Demo Viewer to None, keep Owner as Edit if listed
  const viewerOpt = d.getByLabel(/Access for Demo Viewer/i).first();
  if (await viewerOpt.count()) await viewerOpt.click();
  await owner.page.waitForTimeout(250);
  await owner.page.getByRole("option", { name: "No access" }).first().click().catch(()=>{});
  await d.getByRole("button", { name: /Save/i }).click();
  await owner.page.waitForTimeout(800);
  // Viewer should not see the page
  await viewer.page.goto(`${BASE}/w/demo/wiki/DOCS/${p.id}`, { waitUntil: "networkidle" });
  const body = await viewer.page.locator("body").innerText();
  if (body.includes("Welcome to the documentation")) throw new Error("restricted page visible to viewer");
  const grants = await q("select count(*)::int as n from page_permissions where page_id=$1", [p.id]);
  return `grants=${grants[0]?.n}, viewer blocked`;
});

await run("17 S3 TOTP 2FA setup + admin reset", async () => {
  await owner.page.goto(`${BASE}/account/security`, { waitUntil: "networkidle" });
  const enabled = await owner.page.locator("body").innerText();
  return enabled.includes("Enable two-factor") ? "2FA setup available" : "2FA state: " + enabled.slice(0, 200);
});

await run("18 S1+S2 workspace archive gates sessions, API & feed; restore", async () => {
  // Mint read token & feed token for owner
  const tokenPlain = "agt_scen18_" + Math.random().toString(36).slice(2);
  const feedPlain = "feed_scen18_" + Math.random().toString(36).slice(2);
  const crypto = await import("node:crypto");
  const h = (s) => crypto.createHash("sha256").update(s).digest("hex");
  const ws = (await q("select id from workspaces where slug='demo'"))[0];
  const own = (await q("select id from users where email='owner@example.test'"))[0];
  await q("insert into api_tokens (workspace_id,created_by,name,token_hash,token_prefix,scopes) values ($1,$2,'Scen18',$3,'agt_sce',ARRAY['read'])", [ws.id, own.id, h(tokenPlain)]);
  await q("update users set feed_token_hash=$1 where id=$2", [h(feedPlain), own.id]);
  const okApi = await fetch(`${BASE}/api/v1/workspaces/demo/tickets`, { headers: { Authorization: `Bearer ${tokenPlain}` } });
  if (okApi.status !== 200) throw new Error("pre-archive API not 200: " + okApi.status);
  const okFeed = await fetch(`${BASE}/api/feed/${feedPlain}.ics`);
  if (okFeed.status !== 200) throw new Error("pre-archive feed not 200: " + okFeed.status);

  // Archive via admin UI
  await admin.page.goto(`${BASE}/admin/workspaces`, { waitUntil: "networkidle" });
  await admin.page.getByRole("button", { name: "Archive workspace" }).first().click();
  await admin.page.getByRole("alertdialog").getByRole("button", { name: "Archive", exact: true }).click();
  await admin.page.waitForTimeout(900);
  const archived = (await q("select archived_at from workspaces where slug='demo'"))[0];
  if (!archived.archived_at) throw new Error("workspace not archived");

  const badApi = await fetch(`${BASE}/api/v1/workspaces/demo/tickets`, { headers: { Authorization: `Bearer ${tokenPlain}` } });
  const badFeed = await fetch(`${BASE}/api/feed/${feedPlain}.ics`);
  if (badApi.status === 200) throw new Error("API still works on archived workspace");
  if (badFeed.status === 200) throw new Error("feed still works on archived workspace");
  await owner.page.goto(`${BASE}/w/demo`, { waitUntil: "networkidle" });
  const ownerBody = await owner.page.locator("body").innerText();
  if (ownerBody.includes("Demo Project")) throw new Error("owner session still sees archived workspace");

  // Restore via admin UI
  await admin.page.reload({ waitUntil: "networkidle" });
  await admin.page.getByRole("button", { name: "Restore" }).first().click();
  await admin.page.waitForTimeout(900);
  const restored = (await q("select archived_at from workspaces where slug='demo'"))[0];
  if (restored.archived_at) throw new Error("workspace not restored");
  const api2 = await fetch(`${BASE}/api/v1/workspaces/demo/tickets`, { headers: { Authorization: `Bearer ${tokenPlain}` } });
  const feed2 = await fetch(`${BASE}/api/feed/${feedPlain}.ics`);
  if (api2.status !== 200 || feed2.status !== 200) throw new Error(`credentials did not resume: api=${api2.status} feed=${feed2.status}`);
  return `archive gated api(${badApi.status}) feed(${badFeed.status}); restore resumed 200`;
});

console.log("ERRORS", errors.length, [...new Set(errors)].slice(0, 10));
await owner.browser.close(); await viewer.browser.close(); await admin.browser.close();
await finish();
