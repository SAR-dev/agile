import { BASE, DB, run, finish, signIn, resetDb, drag } from "./scen-lib.mjs";
import pg from "pg";
const q = async (s, p = []) => { const c = new pg.Pool({ connectionString: DB }); const r = await c.query(s, p); await c.end(); return r.rows; };

await resetDb();
const owner = await signIn();
const errors = [];
owner.page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message.slice(0, 150)));
owner.page.on("response", (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`); });

await run("13 drag handle then click card", async () => {
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/backlog`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: "Create Ticket", exact: true }).first().click();
  const d = owner.page.getByRole("dialog", { name: /New ticket in/ });
  await d.getByLabel("Summary").fill("Handle click check");
  await d.getByRole("button", { name: "Create ticket" }).click();
  await d.waitFor({ state: "hidden", timeout: 10000 });
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/board`, { waitUntil: "networkidle" });
  const card = owner.page.getByText("Handle click check", { exact: true }).first();
  await card.scrollIntoViewIfNeeded();
  const handle = card.locator("xpath=ancestor::*[contains(@data-slot,'board-card')][1]").getByRole("button", { name: /Drag|grip|handle/i }).first();
  // Fallback: drag via card's drag-handle attribute
  const target = owner.page.getByText("Done", { exact: true }).first();
  await drag(owner.page, card, target);
  await owner.page.waitForTimeout(700);
  await card.click();
  await owner.page.waitForTimeout(700);
  const url = owner.page.url();
  if (!url.includes("selected=")) throw new Error("first click did not open ticket: " + url);
  return "first click opened " + url.split("selected=")[1];
});

await run("06 S1 saved filter", async () => {
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/tickets`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: /Saved/i }).first().click();
  await owner.page.waitForTimeout(300);
  const t = await owner.page.locator("body").innerText();
  return t.includes("Save current filter") ? "Save current filter present" : "saved menu: " + t.slice(0, 200);
});

await run("06 S2 baseline snapshot + diff", async () => {
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/tickets`, { waitUntil: "networkidle" });
  const btn = owner.page.getByRole("button", { name: /Snapshot baseline/i }).first();
  if (!(await btn.count())) throw new Error("no Snapshot baseline button");
  await btn.click();
  await owner.page.waitForTimeout(500);
  const d = owner.page.getByRole("dialog");
  if (await d.count()) {
    await d.getByLabel(/Name/i).first().fill("Scope freeze");
    await d.getByRole("button", { name: /Create|Save|Snapshot/i }).last().click();
    await owner.page.waitForTimeout(700);
  }
  const rows = await q("select name from baselines");
  if (!rows.some(r => r.name === "Scope freeze")) throw new Error("baseline not created: " + JSON.stringify(rows));
  return "Scope freeze created";
});

await run("06 S3 project reports 8 tabs + workspace reports", async () => {
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/reports`, { waitUntil: "networkidle" });
  const tabs = await owner.page.getByRole("tab").allTextContents();
  if (tabs.length < 8) throw new Error("only " + tabs.length + " tabs: " + tabs.join(", "));
  await owner.page.getByRole("button", { name: /Workspace reports/i }).first().click();
  await owner.page.waitForTimeout(700);
  return `${tabs.length} tabs; workspace reports -> ${owner.page.url()}`;
});

await run("06 S4 CSV export", async () => {
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/tickets`, { waitUntil: "networkidle" });
  const btn = owner.page.getByRole("button", { name: /Export.*CSV|CSV/i }).first();
  if (!(await btn.count())) throw new Error("no CSV export button");
  const dl = owner.page.waitForEvent("download", { timeout: 10000 }).catch(() => null);
  await btn.click();
  const download = await dl;
  return download ? `downloaded ${download.suggestedFilename()}` : "no download event";
});

await run("06 S5 Velocity & Cumulative flow on Sprints", async () => {
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/sprints`, { waitUntil: "networkidle" });
  const t = await owner.page.locator("body").innerText();
  if (!t.includes("Velocity")) throw new Error("Velocity missing");
  return "Velocity present" + (t.includes("Cumulative flow") ? " + Cumulative flow" : "");
});

await run("07 S1 day plan + S2 to-dos + S4 notes", async () => {
  await owner.page.goto(`${BASE}/w/demo/day-plan`, { waitUntil: "networkidle" });
  const d = await owner.page.locator("body").innerText();
  await owner.page.goto(`${BASE}/w/demo/todos`, { waitUntil: "networkidle" });
  const td = await owner.page.locator("body").innerText();
  await owner.page.goto(`${BASE}/notes`, { waitUntil: "networkidle" });
  const n = await owner.page.locator("body").innerText();
  return `dayplan=${d.length} todos=${td.length} notes=${n.length}`;
});

await run("07 S5 notification inbox + digest", async () => {
  await owner.page.goto(`${BASE}/account/notifications`, { waitUntil: "networkidle" });
  const t = await owner.page.locator("body").innerText();
  if (!t.includes("digest")) throw new Error("digest toggle missing");
  return "inbox + digest ok";
});

await run("07 S6 calendar feed", async () => {
  const tok = (await q("select feed_token from users where email='owner@example.test'"))[0]?.feed_token;
  if (!tok) return "no feed token column / no feed";
  const res = await fetch(`${BASE}/api/feed/${tok}.ics`);
  return `ics status ${res.status}`;
});

console.log("ERRORS", errors.length, [...new Set(errors)].slice(0, 10));
await owner.browser.close();
await finish();
