import { BASE, DB, run, finish, signIn, resetDb } from "./scen-lib.mjs";
import pg from "pg";
const q = async (s, p = []) => { const c = new pg.Pool({ connectionString: DB }); const r = await c.query(s, p); await c.end(); return r.rows; };

await resetDb();
const owner = await signIn();
const errors = [];
owner.page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message.slice(0, 150)));
owner.page.on("response", (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`); });

await run("15 S1 create default Bug template with checklist & subtasks", async () => {
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/settings`, { waitUntil: "networkidle" });
  await owner.page.getByRole("tab", { name: /Ticket templates/i }).click();
  await owner.page.getByRole("button", { name: "Add ticket template" }).click();
  const d = owner.page.getByRole("dialog");
  await d.locator("#ticket-template-name").fill("Bug fix starter");
  await d.locator("#ticket-template-type").click();
  await owner.page.waitForTimeout(250);
  await owner.page.getByRole("option", { name: "Bug", exact: true }).first().click();
  await owner.page.waitForTimeout(200);
  await d.locator("#ticket-template-title").fill("Investigate: ");
  await d.locator("#ticket-template-description").fill("Reproduce, diagnose, fix, verify.");
  await d.locator("#ticket-template-checklist").fill("[ ] Reproduce with a sample file\n[ ] Root-cause in code\n[x] Add regression test plan");
  await d.locator("#ticket-template-subtasks").fill("Write failing test\nImplement fix");
  await d.locator("#ticket-template-default").click();
  await d.getByRole("button", { name: "Add ticket template" }).last().click();
  await owner.page.waitForTimeout(800);
  const rows = await q("select name,is_default,title_template,checklist,subtasks from ticket_templates where name='Bug fix starter'");
  if (!rows[0]?.is_default) throw new Error("template not saved as default: " + JSON.stringify(rows));
  return "template saved as Bug default";
});

await run("15 S2 create ticket from default template", async () => {
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/backlog`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: "Create Ticket", exact: true }).first().click();
  const d = owner.page.getByRole("dialog", { name: /New ticket in/ });
  await d.getByLabel("Type").first().click(); await owner.page.waitForTimeout(200);
  await owner.page.getByRole("option", { name: "Bug", exact: true }).first().click(); await owner.page.waitForTimeout(250);
  const summary = d.getByLabel("Summary");
  const val = await summary.inputValue();
  if (!val.includes("Investigate:")) throw new Error("prefilled title missing: " + JSON.stringify(val));
  await summary.fill("Investigate: CSV export mojibake");
  await d.getByRole("button", { name: "Estimate (points)" }).or(d.getByRole("button", { name: /^Estimate \(points\):/ })).first().click();
  await owner.page.waitForTimeout(200);
  await owner.page.getByRole("menuitemradio", { name: "5 points", exact: true }).first().click();
  await d.getByRole("button", { name: "Create ticket" }).click();
  await d.waitFor({ state: "hidden", timeout: 12000 });
  await owner.page.waitForTimeout(800);
  const rows = await q("select t.number,t.title,t.estimate from tickets t where t.title='Investigate: CSV export mojibake'");
  if (!rows[0]) throw new Error("ticket not created");
  const subs = await q("select count(*)::int as n from ticket_checklists c join tickets t on t.id=c.ticket_id where t.number=$1", [rows[0].number]);
  return `created ${rows[0].number} with estimate ${rows[0].estimate}`;
});

await run("15 S3 checklist toggle + subtasks + worklog", async () => {
  const row = (await q("select t.number,t.id from tickets t where t.title='Investigate: CSV export mojibake'"))[0];
  const key = `DEMO-${row.number}`;
  await owner.page.goto(`${BASE}/w/demo/tickets/${key}`, { waitUntil: "networkidle" });
  const body = await owner.page.locator("body").innerText();
  if (!body.includes("Reproduce with a sample file")) throw new Error("checklist missing on ticket: " + body.slice(0, 500));
  if (!body.includes("Write failing test")) throw new Error("subtask missing on ticket");
  // Log 3h 30m via time tracking
  const timeSpent = owner.page.getByLabel(/Time spent/i).first();
  if (await timeSpent.count()) {
    await timeSpent.fill("3h 30m");
    await owner.page.getByRole("button", { name: /Log time|Add time/i }).first().click();
    await owner.page.waitForTimeout(700);
  }
  const wl = await q("select sum(minutes)::int as mins from worklogs where ticket_id=$1", [row.id]);
  return `worklog minutes=${wl[0]?.mins ?? 0}`;
});

await run("15 S4 reports: estimate accuracy + workload + recurring repeat", async () => {
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/reports?view=estimate-accuracy`, { waitUntil: "networkidle" });
  const t = await owner.page.locator("body").innerText();
  if (!t.includes("Estimate vs logged time")) throw new Error("estimate accuracy view missing: " + t.slice(0, 400));
  await owner.page.goto(`${BASE}/w/demo/p/DEMO/settings`, { waitUntil: "networkidle" });
  await owner.page.getByRole("tab", { name: /Ticket templates/i }).click();
  const repeat = owner.page.getByRole("button", { name: "Repeat…" }).first();
  if (!(await repeat.count())) throw new Error("no Repeat... button");
  await repeat.click();
  await owner.page.waitForTimeout(400);
  const d = owner.page.getByRole("dialog");
  if (await d.count()) {
    await d.getByRole("button", { name: /Create repeat/i }).click();
    await owner.page.waitForTimeout(700);
  }
  const rules = await q("select count(*)::int as n from recurring_rules");
  return `estimate accuracy ok; recurring rules=${rules[0]?.n}`;
});

console.log("ERRORS", errors.length, [...new Set(errors)].slice(0, 10));
await owner.browser.close();
await finish();
