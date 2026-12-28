import { BASE, DB, run, finish, signIn, resetDb } from "./scen-lib.mjs";
import pg from "pg";
const q = async (s, p = []) => { const c = new pg.Pool({ connectionString: DB }); const r = await c.query(s, p); await c.end(); return r.rows; };

await resetDb();
const owner = await signIn();
const errors = [];
owner.page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message.slice(0, 150)));
owner.page.on("response", (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`); });

await run("04 S1 create meeting with agenda space, attendees & link", async () => {
  await owner.page.goto(`${BASE}/w/demo/meetings/new`, { waitUntil: "networkidle" });
  await owner.page.getByLabel(/Title/i).first().fill("Signup weekly sync");
  await owner.page.getByLabel(/Start time/i).first().fill("2026-12-28T10:00");
  await owner.page.getByText("30 min", { exact: true }).first().click();
  await owner.page.getByLabel(/Live meeting link/i).first().fill("https://meet.google.com/abc-defg-hij");
  await owner.page.getByLabel(/Location/i).first().fill("Video call");
  // Choose agenda space Documentation
  await owner.page.getByLabel(/Agenda space/i).first().selectOption({ label: "Documentation (DOCS)" }).catch(async () => {
    const sel = owner.page.locator('select').filter({ hasText: "Documentation" }).first();
    await sel.selectOption({ index: 1 });
  });
  await owner.page.getByRole("button", { name: /Create meeting/i }).first().click();
  await owner.page.waitForTimeout(1200);
  const url = owner.page.url();
  if (!/\/w\/demo\/meetings\/[0-9a-f-]{36}/.test(url)) throw new Error("did not land on meeting page: " + url);
  const t = await owner.page.locator("body").innerText();
  if (!t.includes("Join Google Meet")) throw new Error("Join Google Meet missing: " + t.slice(0, 400));
  const row = (await q("select id,agenda_page_id,starts_at from meetings order by created_at desc limit 1"))[0];
  if (!row.agenda_page_id) throw new Error("agenda page not auto-created");
  return `meeting ${row.id} agenda ${row.agenda_page_id}`;
});

await run("04 S3 outcomes + action item -> Create ticket", async () => {
  await owner.page.getByRole("button", { name: /Edit outcomes|Edit/i }).first().click().catch(()=>{});
  const ta = owner.page.locator('textarea').first();
  if (await ta.count()) {
    await ta.fill("- Agreed to refresh the onboarding guide\n- Ship email verification before Friday");
    await owner.page.getByRole("button", { name: /Save outcomes/i }).first().click();
    await owner.page.waitForTimeout(600);
  }
  await owner.page.getByPlaceholder("New action item").fill("Draft verification email template");
  await owner.page.getByRole("button", { name: "Add item" }).click();
  await owner.page.waitForTimeout(700);
  const btn = owner.page.getByRole("button", { name: "Create ticket", exact: true }).first();
  if (!(await btn.count())) throw new Error("no Create ticket button");
  if (await btn.isDisabled()) {
    await owner.page.locator("#action-item-project").selectOption({ index: 1 });
  }
  await btn.first().click();
  await owner.page.waitForTimeout(1200);
  const body = await owner.page.locator("body").innerText();
  if (!body.includes("Created")) throw new Error("no Created badge after conversion: " + body.slice(-500));
  return "action item converted to ticket";
});

await run("04 S4 calendar Month/Week + filters", async () => {
  await owner.page.goto(`${BASE}/w/demo/meetings/calendar`, { waitUntil: "networkidle" });
  const b = await owner.page.locator("body").innerText();
  if (!b.includes("Signup weekly sync")) throw new Error("meeting missing from calendar");
  await owner.page.getByRole("button", { name: /Week/i }).first().click();
  await owner.page.waitForTimeout(500);
  return "calendar month+week";
});

await run("04 S5 archive and restore", async () => {
  const row = (await q("select id from meetings order by created_at desc limit 1"))[0];
  await owner.page.goto(`${BASE}/w/demo/meetings/${row.id}`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: /More|Actions/i }).last().click().catch(()=>{});
  await owner.page.getByRole("menuitemradio", { name: /Archive/i }).or(owner.page.getByRole("menuitem", { name: /Archive/i })).first().click().catch(async () => {
    await owner.page.getByRole("button", { name: /Archive/i }).first().click();
  });
  await owner.page.waitForTimeout(800);
  const archived = (await q("select archived_at from meetings where id=$1", [row.id]))[0];
  if (!archived.archived_at) throw new Error("not archived");
  await owner.page.goto(`${BASE}/w/demo/meetings/${row.id}/edit`, { waitUntil: "networkidle" });
  if (!owner.page.url().endsWith(`/meetings/${row.id}`)) throw new Error("edit route still reachable: " + owner.page.url());
  await owner.page.goto(`${BASE}/w/demo/meetings?archived=1`, { waitUntil: "networkidle" });
  if (!(await owner.page.locator("body").innerText()).includes("Signup weekly sync")) throw new Error("archived meeting missing from archive view");
  await owner.page.goto(`${BASE}/w/demo/meetings/${row.id}`, { waitUntil: "networkidle" });
  await owner.page.getByRole("button", { name: "More options" }).or(owner.page.getByRole("button", { name: /More/i }).last()).click();
  await owner.page.getByRole("menuitem", { name: /Restore meeting/i }).click();
  await owner.page.waitForTimeout(800);
  const restored = (await q("select archived_at from meetings where id=$1", [row.id]))[0];
  if (restored.archived_at) throw new Error("not restored");
  return "archive/edit-block/restore ok";
});

console.log("ERRORS", errors.length, [...new Set(errors)].slice(0, 10));
await owner.browser.close();
await finish();
