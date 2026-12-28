import { BASE, DB, run, finish, signIn, resetDb } from "./scen-lib.mjs";
import pg from "pg";
const q = async (s, p = []) => { const c = new pg.Pool({ connectionString: DB }); const r = await c.query(s, p); await c.end(); return r.rows; };

await resetDb();
const owner = await signIn();
const errors = [];
owner.page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message.slice(0, 150)));
owner.page.on("response", (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`); });

await run("16 S0 create WEB project + labels", async () => {
  await owner.page.goto(`${BASE}/w/demo/projects`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: "Create project" }).click();
  const d = owner.page.getByRole("dialog", { name: "Create project" });
  await d.getByLabel("Name").fill("Website");
  await d.getByLabel("Key").fill("WEB");
  await d.getByRole("button", { name: "Create", exact: true }).click();
  await d.waitFor({ state: "hidden", timeout: 10000 });
  // Create label 'regression' in WEB and DEMO via server action in DB-free way: UI settings
  for (const key of ["WEB", "DEMO"]) {
    await owner.page.goto(`${BASE}/w/demo/p/${key}/settings`, { waitUntil: "networkidle" });
    await owner.page.getByRole("tab", { name: /Labels|Fields/i }).first().click().catch(()=>{});
    const add = owner.page.getByRole("button", { name: /Add label/i }).first();
    if (await add.count()) {
      await add.click();
      const ld = owner.page.getByRole("dialog");
      await ld.getByLabel(/Name/i).first().fill("regression");
      await ld.getByRole("button", { name: /Add label|Create|Save/i }).last().click();
      await owner.page.waitForTimeout(500);
    }
  }
  const labels = await q("select p.key,l.name from labels l join projects p on p.id=l.project_id where l.name='regression'");
  return "labels in " + labels.map(r=>r.key).join(",");
});

await run("16 S1 create story + subtask + comment + link", async () => {
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/backlog`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: "Create Ticket", exact: true }).first().click();
  const d = owner.page.getByRole("dialog", { name: /New ticket in/ });
  await d.getByLabel("Summary").fill("Export button misaligned");
  await d.getByRole("button", { name: "Create ticket" }).click();
  await d.waitFor({ state: "hidden", timeout: 10000 });
  await owner.page.waitForTimeout(700);
  const row = (await q("select number,id from tickets where title='Export button misaligned'"))[0];
  if (!row) throw new Error("story not created");
  // Add subtask via UI on ticket detail
  await owner.page.goto(`${BASE}/w/demo/tickets/DEMO-${row.number}`, { waitUntil: "networkidle" });
  const addSub = owner.page.getByRole("button", { name: /Add subtask/i }).first();
  if (await addSub.count()) {
    await addSub.click();
    const sd = owner.page.getByRole("dialog");
    if (await sd.count()) {
      await sd.getByLabel(/Summary|Title/i).first().fill("Check mobile breakpoints");
      await sd.getByRole("button", { name: /Create/i }).last().click();
      await owner.page.waitForTimeout(600);
    }
  }
  // Comment with mention
  await owner.page.getByLabel("Write a comment").fill("@member@example.test please check the export button");
  await owner.page.keyboard.press("Control+Enter");
  await owner.page.waitForTimeout(700);
  const subs = await q("select number,title,parent_id from tickets where title='Check mobile breakpoints'");
  return `story DEMO-${row.number}, subtasks=${subs.length}`;
});

await run("16 S2 move story to WEB + verify subtree & history", async () => {
  const story = (await q("select number,id from tickets where title='Export button misaligned'"))[0];
  const sub = (await q("select number,parent_id from tickets where title='Check mobile breakpoints'"))[0];
  await owner.page.goto(`${BASE}/w/demo/tickets/DEMO-${story.number}`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: /^Move$/i }).or(owner.page.getByRole("menuitem", { name: /Move to project/i })).first().click();
  await owner.page.waitForTimeout(300);
  await owner.page.getByRole("button", { name: "Move to project…" }).first().click().catch(()=>{});
  const md = owner.page.getByRole("dialog", { name: "Move to project" });
  if (!(await md.count())) throw new Error("move dialog not open");
  await md.locator("#move-target-project").click();
  await owner.page.waitForTimeout(250);
  await owner.page.getByRole("option", { name: "Website" }).or(owner.page.getByRole("option", { name: "WEB" })).first().click();
  await md.getByRole("button", { name: "Move ticket" }).click();
  await owner.page.waitForTimeout(1000);
  const moved = (await q("select t.number,p.key,t.parent_id,t.sprint_id from tickets t join projects p on p.id=t.project_id where t.id=$1", [story.id]))[0];
  const movedSub = sub ? (await q("select t.number,p.key,t.parent_id from tickets t join projects p on p.id=t.project_id where t.id=$1", [sub.number ? (await q("select id from tickets where number=$1", [sub.number]))[0].id : ""]))[0] : null;
  if (moved.key !== "WEB") throw new Error("story not moved: " + JSON.stringify(moved));
  if (movedSub && movedSub.parent_id !== story.id) throw new Error("subtask parent broken: " + JSON.stringify(movedSub));
  const old = await owner.page.goto(`${BASE}/w/demo/tickets/DEMO-${story.number}`, { waitUntil: "networkidle" });
  if (!(await owner.page.locator("body").innerText()).includes("Page not found")) throw new Error("old key still resolves");
  return `moved to ${moved.key}-${moved.number}, subtask ${movedSub?.key}-${movedSub?.number}, old key 404`;
});

console.log("ERRORS", errors.length, [...new Set(errors)].slice(0, 10));
await owner.browser.close();
await finish();
