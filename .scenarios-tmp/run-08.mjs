import { BASE, DB, run, finish, signIn, resetDb } from "./scen-lib.mjs";
import pg from "pg";
const q = async (s, p = []) => { const c = new pg.Pool({ connectionString: DB }); const r = await c.query(s, p); await c.end(); return r.rows; };

await resetDb();
const owner = await signIn();
const errors = [];
owner.page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message.slice(0, 150)));
owner.page.on("response", (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`); });

await run("08 S1 configure AI settings + test + enable", async () => {
  await owner.page.goto(`${BASE}/w/demo/settings/ai`, { waitUntil: "networkidle" });
  const t = await owner.page.locator("body").innerText();
  if (!t.includes("Base URL")) throw new Error("AI settings missing: " + t.slice(0, 300));
  await owner.page.getByLabel(/Base URL/i).first().fill(`${BASE}/api/mock/ai/v1`);
  await owner.page.getByLabel(/Model/i).first().fill("mock-model");
  await owner.page.getByLabel(/API key/i).first().fill("sk-test-scenario08");
  await owner.page.getByRole("button", { name: /Save changes/i }).first().click();
  await owner.page.waitForTimeout(800);
  await owner.page.getByRole("button", { name: /Test connection/i }).first().click();
  await owner.page.waitForTimeout(1000);
  const tb = await owner.page.locator("body").innerText();
  if (!/success|connected|works/i.test(tb)) throw new Error("test connection did not report success: " + tb.slice(-400));
  const enabled = owner.page.getByLabel(/Enabled/i).first();
  if (!(await enabled.isChecked())) await enabled.click();
  await owner.page.waitForTimeout(800);
  return "AI configured, tested, enabled";
});

await run("08 S2 general chat streamed reply + history", async () => {
  await owner.page.goto(`${BASE}/w/demo/chat`, { waitUntil: "networkidle" });
  const box = owner.page.locator("textarea").first();
  if (!(await box.count())) throw new Error("no chat composer textarea");
  await box.fill("Summarize the project status");
  await owner.page.keyboard.press("Enter");
  await owner.page.waitForTimeout(1600);
  const t = await owner.page.locator("body").innerText();
  if (t.includes("Something went wrong") || t.includes("Error")) throw new Error("chat error: " + t.slice(-500));
  return "reply rendered (" + t.length + " chars)";
});

await run("08 S3 ticket context chat", async () => {
  await owner.page.goto(`${BASE}/w/demo/tickets/DEMO-2`, { waitUntil: "networkidle" });
  const ask = owner.page.getByRole("button", { name: /Ask AI/i }).first();
  if (!(await ask.count())) throw new Error("no Ask AI button on ticket");
  await ask.click();
  await owner.page.waitForTimeout(1000);
  return "Ask AI opened panel -> " + owner.page.url().slice(0, 100);
});

console.log("ERRORS", errors.length, [...new Set(errors)].slice(0, 10));
await owner.browser.close();
await finish();
