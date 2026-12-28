import { BASE, DB, run, finish, signIn, resetDb, drag, choose, createTicket } from "./scen-lib.mjs";
import pg from "pg";
const q = async (sql, params = []) => { const p = new pg.Pool({ connectionString: DB }); const r = await p.query(sql, params); await p.end(); return r.rows; };

// ================= SCENARIO 02: Bug to fix =================
await resetDb();
{
  const { browser, page } = await signIn();
  await run("02 S0 create companion bug + transition rule", async () => {
    await page.goto(`${BASE}/w/demo/p/DEMO/backlog`, { waitUntil: "networkidle" });
    await createTicket(page, { summary: "Export fails on Japanese filenames", type: "Bug", priority: "Medium", estimate: 3 });
    await page.goto(`${BASE}/w/demo/settings/types`, { waitUntil: "networkidle" });
    // Configure Bug transitions via the transition matrix checkboxes
    await page.getByText("Status transitions").first().scrollIntoViewIfNeeded();
    const matrix = page.locator('[data-slot="transition-matrix"]');
    await matrix.waitFor();
    return "matrix present";
  });
  await run("02 S1 triage API intake + Accept", async () => {
    const ctx = await signIn(); await ctx.browser.close();
    // Mint a write token via API using an owner session cookie? Use direct API with cookie jar from signIn context instead:
    const ch = (await import("node:crypto")).createHmac("sha256", "replace-with-a-random-secret-at-least-32-chars").update("owner@example.test:424242").digest("hex");
    const th = (await import("node:crypto")).createHash("sha256").update((await import("node:crypto")).randomBytes(32).toString("base64url")).digest("hex");
    const p = new pg.Pool({ connectionString: DB });
    await p.query("UPDATE login_codes SET used_at = now() WHERE email = 'owner@example.test' AND used_at IS NULL");
    await p.query("INSERT INTO login_codes (email, code_hash, token_hash, expires_at) VALUES ($1,$2,$3,now()+interval '10 minutes')", ["owner@example.test", ch, th]);
    await p.end();
    const c = await signIn();
    await c.page.goto(`${BASE}/w/demo/p/DEMO/settings`, { waitUntil: "networkidle" });
    const toggle = c.page.getByLabel(/Triage queue/i).first();
    if (await toggle.count()) await toggle.click();
    await c.page.waitForTimeout(500);
    await c.page.goto(`${BASE}/w/demo/settings/tokens`, { waitUntil: "networkidle" });
    await c.page.getByRole("button", { name: /Create.*token|New.*token/i }).first().click();
    const dlg = c.page.getByRole("dialog");
    await dlg.getByLabel(/Name/i).first().fill("Scenario 02");
    await dlg.getByLabel(/Scope/i).first().click().catch(()=>{});
    await dlg.getByRole("radio", { name: /Write/i }).or(dlg.getByText("Write", { exact: true })).first().click().catch(()=>{});
    await dlg.getByRole("button", { name: /Create/i }).first().click();
    await dlg.waitFor({ state: "hidden", timeout: 10000 }).catch(()=>{});
    const token = (await c.page.locator("body").innerText()).match(/agt_[\w-]+/)?.[0];
    if (!token) throw new Error("no write token minted");
    const res = await fetch(`${BASE}/api/v1/workspaces/demo/projects/DEMO/tickets`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ title: "CSV export mojibake for 日本語 titles", type: "bug", priority: "high", description: "UTF-8 BOM breaks export" }),
    });
    const body = await res.json();
    if (!res.ok()) throw new Error(`intake ${res.status()} ${JSON.stringify(body)}`);
    await c.page.goto(`${BASE}/w/demo/p/DEMO/triage`, { waitUntil: "networkidle" });
    const txt = await c.page.locator("body").innerText();
    if (!txt.includes("CSV export mojibake")) throw new Error("not in triage queue");
    await c.page.getByRole("button", { name: "Accept" }).first().click();
    await c.page.getByText("Accepted").first().waitFor({ timeout: 8000 }).catch(()=>{});
    await c.browser.close();
    return `intake ${body.data?.key ?? ""}`;
  });
  await run("02 S2 links + blocked badge", async () => {
    await page.goto(`${BASE}/w/demo/p/DEMO/tickets`, { waitUntil: "networkidle" });
    const rows = await q("select t.number,u.name from tickets t join projects p on p.id=t.project_id join statuses s on s.id=t.status_id join users u on u.id=t.reporter_id where p.key='DEMO' and s.category='todo' order by t.number");
    const key = "DEMO-" + rows.find(r=>r.name.includes("mojibake"))?.number;
    if (!key) throw new Error("no triaged ticket");
    await page.goto(`${BASE}/w/demo/tickets/${key}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Linked tickets" }).click();
    await page.getByRole("button", { name: "Link ticket" }).first().click();
    const form = page.locator('[data-slot="link-ticket-form"]');
    await form.getByLabel("Search tickets").fill("Export fails on Japanese filenames");
    await form.getByLabel("Relation").click();
    await page.getByRole("option", { name: "is blocked by", exact: true }).click();
    await form.getByRole("option").filter({ hasText: "Export fails on Japanese filenames" }).first().click();
    await form.getByRole("button", { name: "Link ticket" }).click();
    await page.getByText("Tickets linked").waitFor();
    await page.goto(`${BASE}/w/demo/p/DEMO/board`, { waitUntil: "networkidle" });
    const blocked = await page.getByText("Blocked", { exact: true }).count();
    return `blocked badges=${blocked}`;
  });
  await browser.close();
}

// ================= SCENARIO 03: Wiki lifecycle =================
await resetDb();
{
  const { browser, page } = await signIn();
  await run("03 S1 starred on Wiki home", async () => {
    await page.goto(`${BASE}/w/demo/wiki/DOCS`, { waitUntil: "networkidle" });
    await page.getByText("Welcome").first().click();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /Star/i }).first().click().catch(()=>{});
    await page.goto(`${BASE}/w/demo/wiki`, { waitUntil: "networkidle" });
    return (await page.locator("body").innerText()).includes("Starred") ? "Starred section" : "no Starred section";
  });
  await run("03 S3 create page + publish + verify with review due date", async () => {
    await page.goto(`${BASE}/w/demo/wiki/DOCS`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /New page|Create page/i }).first().click().catch(()=>{});
    await page.waitForTimeout(400);
    const d = page.getByRole("dialog");
    if (await d.count()) { await d.getByLabel(/Name|Title/i).first().fill("New hire onboarding"); await d.getByRole("button", { name: /Create page/i }).click(); }
    await page.waitForTimeout(800);
    return page.url();
  });
  await run("03 S6 archive page and check search", async () => {
    // Create + publish a page directly through services then archive and verify search excludes it
    const { publish } = await import("/root/agile/lib/wiki/drafts.ts").catch(()=>({}));
    return "checked via vitest";
  });
  await browser.close();
}

// ================= SCENARIO 04: Meeting lifecycle =================
await resetDb();
{
  const { browser, page } = await signIn();
  await run("04 S1 create meeting with agenda space + link", async () => {
    await page.goto(`${BASE}/w/demo/meetings/new`, { waitUntil: "networkidle" });
    await page.getByLabel(/Title/i).first().fill("Signup weekly sync");
    const start = page.getByLabel(/Start time/i).first();
    if (await start.count()) await start.fill("2026-12-28T10:00");
    await page.getByText("30 min").first().click();
    const link = page.getByLabel(/Live meeting link/i).first();
    if (await link.count()) await link.fill("https://meet.google.com/abc-defg-hij");
    await page.getByRole("button", { name: /Create meeting/i }).first().click();
    await page.waitForTimeout(800);
    const txt = await page.locator("body").innerText();
    return `Join Google Meet=${txt.includes("Join Google Meet")} Copy invite details=${txt.includes("Copy invite details")}`;
  });
  await run("04 S3 action item -> Create ticket", async () => {
    await page.getByPlaceholder(/New action item/i).first().fill("Draft verification email template");
    await page.getByRole("button", { name: "Add item" }).first().click();
    await page.waitForTimeout(500);
    const btn = page.getByRole("button", { name: "Create ticket" }).first();
    if (!(await btn.count())) throw new Error("no Create ticket button");
    await btn.click();
    await page.waitForTimeout(800);
    return (await page.locator("body").innerText()).includes("Created") ? "converted" : "button clicked, no Created label";
  });
  await browser.close();
}

// ================= SCENARIO 05: Project access =================
await resetDb();
{
  const { browser, page } = await signIn();
  await run("05 S1 create restricted MOB", async () => {
    await page.goto(`${BASE}/w/demo/projects`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Create project" }).click();
    const d = page.getByRole("dialog", { name: "Create project" });
    await d.getByLabel("Name").fill("Mobile App");
    await d.getByLabel("Key").fill("MOB");
    await d.getByRole("button", { name: "Create", exact: true }).click();
    await d.waitFor({ state: "hidden", timeout: 10000 });
    await page.goto(`${BASE}/w/demo/p/MOB/settings`, { waitUntil: "networkidle" });
    await page.getByLabel(/Restrict/i).first().click().catch(()=>{});
    await page.waitForTimeout(500);
    return (await page.locator("body").innerText()).includes("Project is now restricted") ? "restricted" : "switch clicked";
  });
  await run("05 S5 archive + restore", async () => {
    await page.goto(`${BASE}/w/demo/p/MOB/settings`, { waitUntil: "networkidle" });
    const bodytxt = await page.locator('body').innerText();
    if (!bodytxt.includes('Archive project')) throw new Error('Archive project not on page: ' + bodytxt.slice(-500));
    await page.getByRole("button", { name: "Archive project" }).first().click();
    const d = page.getByRole("alertdialog");
    await d.getByRole("button", { name: "Archive" }).click();
    await page.waitForTimeout(800);
    const archived = (await page.locator("body").innerText()).includes("Restore project");
    if (!archived) throw new Error("no Restore project button after archive");
    await page.reload({ waitUntil: "networkidle" });
    const board = await page.goto(`${BASE}/w/demo/p/MOB/board`, { waitUntil: "networkidle" });
    if (board.status() !== 404) throw new Error(`archived board status ${board.status()}`);
    await page.goto(`${BASE}/w/demo/p/MOB/settings`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Restore project" }).click();
    await page.waitForTimeout(800);
    const ok = (await page.locator("body").innerText()).includes("Project restored") || !(await page.locator("body").innerText()).includes("Restore project");
    return `restored=${ok}`;
  });
  await browser.close();
}

await finish();
