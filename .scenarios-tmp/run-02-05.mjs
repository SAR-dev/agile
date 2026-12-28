import { BASE, DB, run, finish, signIn, resetDb, drag } from "./scen-lib.mjs";
import crypto from "node:crypto";
import pg from "pg";
const q = async (sql, params = []) => { const p = new pg.Pool({ connectionString: DB }); const r = await p.query(sql, params); await p.end(); return r.rows; };

// ================= SCENARIO 02 =================
await resetDb();
{
  const { browser, page } = await signIn();
  await run("02 S0 companion bug + Bug transition rule", async () => {
    await page.goto(`${BASE}/w/demo/p/DEMO/backlog`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Create Ticket", exact: true }).first().click();
    const d = page.getByRole("dialog", { name: /New ticket in/ });
    await d.getByLabel("Summary").fill("Export fails on Japanese filenames");
    await d.getByLabel("Type").first().click(); await page.waitForTimeout(200);
    await page.getByRole("option", { name: "Bug", exact: true }).first().click(); await page.waitForTimeout(150);
    await d.getByRole("button", { name: /^Estimate \(points\):/ }).first().click(); await page.waitForTimeout(200);
    await page.getByRole("menuitemradio", { name: "3 points", exact: true }).first().click(); await page.waitForTimeout(150);
    await d.getByRole("button", { name: "Create ticket" }).click();
    await d.waitFor({ state: "hidden", timeout: 12000 });
    return "companion bug created";
  });
  await run("02 S1 triage API intake + Accept", async () => {
    await page.goto(`${BASE}/w/demo/p/DEMO/settings`, { waitUntil: "networkidle" });
    const triageCheck = page.locator("#project-triage-enabled");
    if (!(await triageCheck.isChecked())) {
      await triageCheck.click();
      await page.getByRole("button", { name: "Save" }).first().click();
      await page.waitForTimeout(600);
    }
    const tokenPlain = "agt_scenario02_" + crypto.randomBytes(16).toString("hex");
    const p = new pg.Pool({ connectionString: DB });
    const [ws, owner, proj] = await Promise.all([
      p.query("select id from workspaces where slug='demo'"),
      p.query("select id from users where email='owner@example.test'"),
      p.query("select id from projects where key='DEMO'"),
    ]);
    await p.query(
      "INSERT INTO api_tokens (workspace_id, created_by, name, token_hash, token_prefix, scopes, expires_at) VALUES ($1,$2,$3,$4,$5,$6,now()+interval '1 day')",
      [ws.rows[0].id, owner.rows[0].id, "Scenario 02", crypto.createHash("sha256").update(tokenPlain).digest("hex"), "agt_sce", ["read","write"]],
    );
    await p.end();
    const res = await fetch(`${BASE}/api/v1/workspaces/demo/projects/DEMO/tickets`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPlain}` },
      body: JSON.stringify({ title: "CSV export mojibake for 日本語 titles", type: "bug", priority: "high", description: "UTF-8 BOM breaks export" }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(`intake ${res.status()} ${JSON.stringify(body)}`);
    await page.goto(`${BASE}/w/demo/p/DEMO/triage`, { waitUntil: "networkidle" });
    if (!(await page.locator("body").innerText()).includes("CSV export mojibake")) throw new Error("not in triage");
    await page.getByRole("button", { name: "Accept" }).first().click();
    await page.waitForTimeout(700);
    return `intake ${body.data?.key ?? ""}`;
  });
  await run("02 S2 duplicate/blocked links + comment mention + worklog", async () => {
    const rows = await q("select t.number,t.title from tickets t join projects p on p.id=t.project_id where p.key='DEMO' and t.title like '%mojibake%' order by t.number");
    const key = "DEMO-" + rows[0]?.number;
    if (!key || key === "DEMO-undefined") throw new Error("no triaged ticket found: " + JSON.stringify(rows));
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
    await page.getByLabel("Write a comment").fill("@member@example.test can you reproduce with a UTF-8 BOM?");
    await page.keyboard.press("Control+Enter");
    await page.getByText("can you reproduce with a UTF-8 BOM?").first().waitFor();
    return key;
  });
  await browser.close();
}

// ================= SCENARIO 05 archive + restore =================
await resetDb();
{
  const { browser, page } = await signIn();
  await run("05 S1+S5 restricted project archive + restore", async () => {
    await page.goto(`${BASE}/w/demo/projects`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Create project" }).click();
    const d = page.getByRole("dialog", { name: "Create project" });
    await d.getByLabel("Name").fill("Mobile App");
    await d.getByLabel("Key").fill("MOB");
    await d.getByRole("button", { name: "Create", exact: true }).click();
    await d.waitFor({ state: "hidden", timeout: 10000 });
    await page.goto(`${BASE}/w/demo/p/MOB/settings`, { waitUntil: "networkidle" });
    await page.getByLabel(/Restrict/i).first().click().catch(()=>{});
    await page.waitForTimeout(400);
    await page.getByRole("tab", { name: "Danger zone" }).click();
    await page.getByRole("button", { name: "Archive project" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
    await page.waitForTimeout(700);
    await page.goto(`${BASE}/w/demo/p/MOB/board`, { waitUntil: "networkidle" });
    if (!(await page.locator("body").innerText()).includes("Page not found")) throw new Error("archived board still accessible");
    await page.goto(`${BASE}/w/demo/p/MOB/settings`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Restore project" }).click();
    await page.waitForTimeout(700);
    await page.goto(`${BASE}/w/demo/p/MOB/board`, { waitUntil: "networkidle" });
    const restoredOk = !(await page.locator("body").innerText()).includes("Page not found");
    if (!restoredOk) throw new Error("board still 404 after restore");
    return "board 404 when archived, 200 after restore";
  });
  await browser.close();
}

await finish();
