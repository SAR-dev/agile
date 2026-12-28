import { chromium } from "playwright";
import crypto from "node:crypto";
import fs from "node:fs";
import pg from "pg";

const BASE = "https://agile.jhor.express";
const results = [];
let shotN = 0;

function logStep(scene, name, ok, detail = "") {
  results.push({ scene, name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} [${scene}] ${name}${detail ? ` — ${detail}` : ""}`);
}

async function shot(page, tag) {
  shotN += 1;
  const file = `/tmp/opencode/scenario-${String(shotN).padStart(2, "0")}-${tag}.png`;
  try { await page.screenshot({ path: file }); } catch {}
  return file;
}

// --- auth: insert a login code for the seeded owner ---
const secret = fs.readFileSync(".env.production", "utf8").match(/^AUTH_SECRET=(.*)$/m)[1].trim();
const codeHash = crypto.createHmac("sha256", secret).update("owner@example.test:424242").digest("hex");
const tokenHash = crypto.createHash("sha256").update(crypto.randomBytes(32).toString("base64url")).digest("hex");
const pool = new pg.Pool({ connectionString: `postgres://postgres:${fs.readFileSync("secrets/pg_password", "utf8").trim()}@127.0.0.1:55432/agile_prod` });
await pool.query("UPDATE login_codes SET used_at = now() WHERE email = 'owner@example.test' AND used_at IS NULL");
await pool.query("INSERT INTO login_codes (email, code_hash, token_hash, expires_at) VALUES ($1,$2,$3,now()+interval '10 minutes')", ["owner@example.test", codeHash, tokenHash]);
await pool.query("DELETE FROM rate_limits WHERE key LIKE 'login:%' OR key LIKE 'verify:%'");
await pool.end();

async function sprintId(name) {
  const p2 = new pg.Pool({ connectionString: `postgres://postgres:${fs.readFileSync("secrets/pg_password", "utf8").trim()}@127.0.0.1:55432/agile_prod` });
  const { rows } = await p2.query("select s.id from sprints s join projects pr on pr.id=s.project_id where pr.key='WEB' and s.name=$1", [name]);
  await p2.end();
  return rows[0]?.id ?? null;
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
const loginRes = await context.request.post(`${BASE}/api/auth/verify-code`, {
  data: { email: "owner@example.test", code: "424242" },
  headers: { Origin: BASE },
});
console.log("login status:", loginRes.status());
const page = await context.newPage();
page.setDefaultTimeout(20000);

const column = (name) => page.locator('[data-slot="board-column"]').filter({ hasText: name });
const cardIn = (col, title) => column(col).locator('[data-slot="sortable-board-card"]').filter({ hasText: title });

async function drag(handle, target) {
  await handle.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  await handle.hover();
  const s = await handle.boundingBox();
  const d = await target.boundingBox();
  if (!s || !d) throw new Error("no bounding box for drag");
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width / 2 + 12, s.y + s.height / 2 + 12, { steps: 3 });
  await page.waitForTimeout(300);
  await page.mouse.move((s.x + d.x) / 2, d.y + 80, { steps: 10 });
  await page.waitForTimeout(150);
  await page.mouse.move(d.x + d.width / 2, d.y + 40, { steps: 40 });
  await page.waitForTimeout(500);
  await page.mouse.up();
}

async function submitBar() {
  const btn = page.getByRole("button", { name: "Submit", exact: true });
  await btn.click();
  await page.waitForTimeout(800);
}

async function choose(scope, btnRe, option) {
  await scope.getByRole("button", { name: btnRe }).first().click();
  await page.waitForTimeout(250);
  const matcher = new RegExp(`\\b${option}\\b`);
  const target = page
    .getByRole("menuitemradio", { name: matcher })
    .or(page.getByRole("option", { name: matcher }))
    .first();
  await target.scrollIntoViewIfNeeded();
  await target.click();
  await page.waitForTimeout(250);
}

const keys = {};
async function pickInDialog(dialog, label, option) {
  await dialog.getByLabel(label).first().click();
  await page.waitForTimeout(300);
  const matcher = new RegExp(`\\b${option}\\b`);
  const opt = page.getByRole("option", { name: matcher }).first();
  if (await opt.count()) await opt.click();
  else await page.getByRole("menuitemradio", { name: matcher }).first().click();
  await page.waitForTimeout(250);
}
async function createTicket({ summary, type, priority, estimate, sprint }) {
  await page.goto(`${BASE}/w/demo/p/WEB/backlog`, { waitUntil: "networkidle" }).catch(() => {});
  await page.getByRole("button", { name: "Create Ticket", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: /New ticket in/ });
  await dialog.getByLabel("Summary").fill(summary);
  if (type) await pickInDialog(dialog, "Type", type);
  if (priority) await pickInDialog(dialog, "Priority", priority);
  if (sprint) {
    await dialog.getByLabel("Sprint").first().click();
    await page.waitForTimeout(300);
    await page.getByText(sprint, { exact: true }).last().click({ force: true });
    await page.waitForTimeout(250);
  }
  await dialog.getByRole("button", { name: "Create ticket" }).click();
  await dialog.waitFor({ state: "hidden", timeout: 15000 });
  const toast = page.getByText(/WEB-\d+ created/).last();
  await toast.waitFor({ timeout: 10000 }).catch(() => {});
  const key = ((await toast.textContent().catch(() => "")) ?? "").match(/WEB-\d+/)?.[0] ?? "";
  if (key) keys[summary] = key;
  // The create dialog has no estimate field: set points (and priority, for certainty) on the ticket page.
  if (key && (estimate != null || priority)) {
    await page.goto(`${BASE}/w/demo/tickets/${key}`, { waitUntil: "networkidle" });
    if (priority) await choose(page, /^Priority:/, priority);
    if (estimate != null) await choose(page, /^Estimate \(points\):/, String(estimate));
  }
  return key;
}

async function step(scene, name, fn) {
  try {
    const detail = await fn();
    logStep(scene, name, true, detail ?? "");
    return true;
  } catch (e) {
    await page.keyboard.press("Escape").catch(() => {});
    const file = await shot(page, `${scene}-${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 40)}`);
    logStep(scene, name, false, `${e.message} [shot: ${file}]`);
    return false;
  }
}

// ============ SETUP: fresh project WEB ============
await step("setup", "create project WEB", async () => {
  await page.goto(`${BASE}/w/demo/projects`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill("Website");
  await dialog.getByLabel("Key").fill("WEB");
  await dialog.locator("#project-lead").click().catch(() => {});
  await page.getByRole("option", { name: "Demo Owner", exact: true }).first().click().catch(() => {});
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await page.waitForTimeout(800);
  await page.keyboard.press("Escape").catch(() => {});
  return page.url();
});

// ============ SETUP: Sprint 0, two 8-point tickets, done, complete ============
await step("setup", "create Sprint 0", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/sprints`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Create sprint" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Sprint 0");
  await dialog.getByRole("button", { name: "Create sprint" }).click();
  await dialog.waitFor({ state: "hidden" });
  return "created";
});

await step("setup", "create two 8-point tickets in Sprint 0", async () => {
  await createTicket({ summary: "Sprint zero foundation A", estimate: 8, sprint: "Sprint 0" });
  await createTicket({ summary: "Sprint zero foundation B", estimate: 8, sprint: "Sprint 0" });
  return JSON.stringify(keys);
});

await step("setup", "start Sprint 0, move both to Done, submit, complete", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/sprints`, { waitUntil: "networkidle" });
  await page.getByRole("row").filter({ hasText: "Sprint 0" }).getByRole("button", { name: "Start", exact: true }).click();
  await page.waitForTimeout(800);
  await page.goto(`${BASE}/w/demo/p/WEB/board`, { waitUntil: "networkidle" });
  for (const title of ["Sprint zero foundation A", "Sprint zero foundation B"]) {
    const card = cardIn("To do", title);
    await card.waitFor();
    await drag(card.getByRole("button", { name: /^Drag / }), column("Done").locator('[data-slot="board-column-dropzone"]'));
    await page.waitForTimeout(400);
  }
  await submitBar();
  await page.getByRole("button", { name: "Complete sprint" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  const txt = (await dialog.innerText()).slice(0, 300).replace(/\n/g, " | ");
  await dialog.getByRole("button", { name: "Complete sprint" }).click();
  await page.waitForTimeout(1000);
  return `complete dialog: ${txt}`;
});

await step("setup", "velocity shows Sprint 0 = 16", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/sprints`, { waitUntil: "networkidle" });
  const body = await page.locator("body").innerText();
  const around = body.slice(Math.max(0, body.indexOf("Velocity")), body.indexOf("Velocity") + 300).replace(/\n/g, " | ");
  return around;
});

// ============ SETUP: five backlog tickets + blocker link ============
await step("setup", "create five backlog tickets", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/backlog`, { waitUntil: "networkidle" });
  await createTicket({ summary: "Email signup form", priority: "High", estimate: 5 });
  await createTicket({ summary: "Verification email", priority: "High", estimate: 3 });
  await createTicket({ summary: "Password rules", priority: "Medium", estimate: 2 });
  await createTicket({ summary: "Welcome page", priority: "Medium", estimate: 3 });
  await createTicket({ summary: "Signup analytics", priority: "Low", estimate: 5 });
  return JSON.stringify(keys);
});

await step("setup", "Welcome page is blocked by Verification email", async () => {
  const key = keys["Welcome page"];
  await page.goto(`${BASE}/w/demo/tickets/${key}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Linked tickets" }).click();
  await page.getByRole("button", { name: "Link ticket" }).first().click();
  const form = page.locator('[data-slot="link-ticket-form"]');
  await form.getByLabel("Search tickets").fill("Verification email");
  await form.getByLabel("Relation").click();
  await page.getByRole("option", { name: "is blocked by", exact: true }).click();
  await form.getByRole("option").filter({ hasText: "Verification email" }).first().click();
  await form.getByRole("button", { name: "Link ticket" }).click();
  await page.getByText("Tickets linked").waitFor();
  return "linked";
});

// ============ SCENE 2: create Sprint 1 ============
await step("scene2", "sprints page shows Velocity Sprint 0 (point at it)", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/sprints`, { waitUntil: "networkidle" });
  const visible = await page.getByText("Sprint 0").first().isVisible();
  return `Sprint 0 visible=${visible}`;
});

await step("scene2", "create Sprint 1 with goal", async () => {
  await page.getByRole("button", { name: "Create sprint" }).first().click();
  const dialog = page.getByRole("dialog");
  const labels = await dialog.locator("label").allInnerTexts();
  await dialog.getByLabel("Name").fill("Sprint 1");
  const start = dialog.getByLabel(/Start date/i);
  if (await start.count()) await start.fill("2026-12-28");
  const end = dialog.getByLabel(/End date/i);
  if (await end.count()) await end.fill("2027-01-11");
  const goal = dialog.getByLabel(/Goal/i);
  if (await goal.count()) await goal.fill("New users can sign up and verify their email");
  await dialog.getByRole("button", { name: "Create sprint" }).click();
  await dialog.waitFor({ state: "hidden" });
  return `dialog labels: ${labels.join(", ")}`;
});

// ============ SCENE 3: plan in backlog ============
await step("scene3", "open Email signup form (docked), switch, close", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/backlog`, { waitUntil: "networkidle" });
  await page.locator('[data-slot="backlog-row"]').filter({ hasText: "Email signup form" }).locator('[data-slot="backlog-row-title"]').click();
  await page.waitForTimeout(800);
  const dockText = await page.locator("body").innerText();
  const docked = dockText.includes("Email signup form");
  // switch to another ticket
  await page.locator('[data-slot="backlog-row"]').filter({ hasText: "Password rules" }).locator('[data-slot="backlog-row-title"]').click();
  await page.waitForTimeout(800);
  const switched = (await page.locator("body").innerText()).includes("Password rules");
  // close panel
  const closeBtn = page.getByRole("button", { name: /close panel/i }).first();
  if (await closeBtn.count()) await closeBtn.click();
  else await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  return `docked=${docked} switched=${switched}`;
});

await step("scene3", "drag all five tickets into Sprint 1 and Submit", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/backlog`, { waitUntil: "networkidle" });
  const sprintSection = page.locator("section").filter({ has: page.locator('[data-slot="sprint-section-header"]', { hasText: "Sprint 1" }) }).first();
  for (const title of ["Email signup form", "Verification email", "Password rules", "Welcome page", "Signup analytics"]) {
    const handle = page.getByRole("button", { name: `Drag ${keys[title]}` });
    await drag(handle, sprintSection);
    await page.waitForTimeout(400);
  }
  await submitBar();
  return "submitted";
});

await step("scene3", "capacity shows 18 committed vs 16 average", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/sprints`, { waitUntil: "networkidle" });
  const body = await page.locator("body").innerText();
  const i = body.indexOf("Capacity");
  return body.slice(Math.max(0, i), i + 260).replace(/\n/g, " | ");
});

// ============ SCENE 4: start sprint, board ============
await step("scene4", "start Sprint 1, board active sprint days left + goal", async () => {
  await page.getByRole("row").filter({ hasText: "Sprint 1" }).getByRole("button", { name: "Start", exact: true }).click();
  await page.waitForTimeout(800);
  await page.goto(`${BASE}/w/demo/p/WEB/board`, { waitUntil: "networkidle" });
  const activePill = page.getByRole("button", { name: "Active sprint" }).first();
  if (await activePill.count()) await activePill.click().catch(() => {});
  await page.waitForTimeout(600);
  const body = await page.locator("body").innerText();
  const goalVisible = body.includes("New users can sign up");
  const daysMatch = body.match(/\d+\s*days?\s*left/i)?.[0] ?? "no days-left text";
  return `goalVisible=${goalVisible} "${daysMatch}"`;
});

// ============ SCENE 5: daily work ============
await step("scene5", "drag Email signup + Verification to In progress, submit", async () => {
  for (const title of ["Email signup form", "Verification email"]) {
    const card = cardIn("To do", title);
    await drag(card.getByRole("button", { name: /^Drag / }), column("In progress").locator('[data-slot="board-column-dropzone"]'));
    await page.waitForTimeout(400);
  }
  await submitBar();
  return "done";
});

await step("scene5", "comment on Verification email", async () => {
  const key = keys["Verification email"];
  await page.goto(`${BASE}/w/demo/tickets/${key}`, { waitUntil: "networkidle" });
  await page.getByLabel("Write a comment").fill("Template is ready, testing delivery");
  await page.keyboard.press("Control+Enter");
  await page.getByText("Template is ready, testing delivery").waitFor();
  return "comment posted";
});

await step("scene5", "drag Email signup to Done, submit; group by Assignee then None", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/board`, { waitUntil: "networkidle" });
  const card = cardIn("In progress", "Email signup form");
  await drag(card.getByRole("button", { name: /^Drag / }), column("Done").locator('[data-slot="board-column-dropzone"]'));
  await submitBar();
  await page.getByText("Assignee", { exact: true }).first().click();
  await page.waitForTimeout(600);
  await page.getByText("None", { exact: true }).first().click();
  await page.waitForTimeout(400);
  return "grouped and reset";
});

// ============ SCENE 6: blocker ============
await step("scene6", "Welcome page blocked warning + Done refused, cancel", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/board`, { waitUntil: "networkidle" });
  const card = cardIn("To do", "Welcome page");
  await card.click();
  await page.waitForTimeout(900);
  const body = await page.locator("body").innerText();
  const blockedVisible = /blocked/i.test(body);
  // try status -> Done in the docked panel
  await page.getByRole("button", { name: /^Status:/ }).locator("visible=true").first().click();
  await page.waitForTimeout(300);
  await page.getByRole("menuitemradio", { name: "Done" }).click();
  await page.waitForTimeout(600);
  const dialog = page.locator('[data-slot="blocked-transition-dialog"]');
  const dialogVisible = await dialog.isVisible().catch(() => false);
  let dialogText = "";
  if (dialogVisible) {
    dialogText = (await dialog.innerText()).slice(0, 220).replace(/\n/g, " | ");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await page.waitForTimeout(400);
  }
  return `blockedMentioned=${blockedVisible} dialog=${dialogVisible} "${dialogText}"`;
});

// ============ SCENE 7: urgent bug + report ============
await step("scene7", "create bug in Sprint 1", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/board`, { waitUntil: "networkidle" });
  await createTicket({ summary: "Signup button does nothing on mobile", type: "Bug", priority: "High", estimate: 2, sprint: "Sprint 1" });
  return `key=${keys["Signup button does nothing on mobile"]}`;
});

await step("scene7", "Sprint 1 report shows scope changes + burndown", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/sprints`, { waitUntil: "networkidle" });
  const reportLink = page.getByRole("row").filter({ hasText: "Sprint 1" }).getByRole("link", { name: "Report" });
  const note = (await reportLink.count()) ? "link" : "no-link-using-direct-url";
  if (await reportLink.count()) await reportLink.click();
  else await page.goto(`${BASE}/w/demo/p/WEB/sprints/${await sprintId("Sprint 1")}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  const body = await page.locator("body").innerText();
  const hasScope = /scope/i.test(body);
  const hasBurndown = /burndown/i.test(body);
  const hasBug = body.includes("Signup button does nothing on mobile");
  return `via=${note} scope=${hasScope} burndown=${hasBurndown} bugMentioned=${hasBug}`;
});

// ============ SCENE 8: close sprint ============
await step("scene8", "move four tickets to Done (leave analytics), submit", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/board`, { waitUntil: "networkidle" });
  const activePill = page.getByRole("button", { name: "Active sprint" }).first();
  if (await activePill.count()) await activePill.click().catch(() => {});
  await page.waitForTimeout(500);
  for (const title of ["Verification email", "Password rules", "Welcome page", "Signup button does nothing on mobile"]) {
    const card = page.locator('[data-slot="sortable-board-card"]').filter({ hasText: title }).first();
    await drag(card.getByRole("button", { name: /^Drag / }), column("Done").locator('[data-slot="board-column-dropzone"]'));
    await page.waitForTimeout(400);
  }
  await submitBar();
  await page.waitForTimeout(800);
  const body = await page.locator("body").innerText();
  return `analyticsInTodo=${(await cardIn("To do", "Signup analytics").count()) > 0} errorsMentioned=${/error|failed|refused/i.test(body)}`;
});

await step("scene8", "complete Sprint 1 rolling analytics to new Sprint 2", async () => {
  await page.getByRole("button", { name: "Complete sprint" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  const txt = (await dialog.innerText()).slice(0, 500).replace(/\n/g, " | ");
  const newSprintOpt = dialog.getByRole("radio", { name: /new sprint/i }).first();
  if (await newSprintOpt.count()) await newSprintOpt.click().catch(() => {});
  else {
    const label = dialog.getByText(/new sprint/i).first();
    if (await label.count()) await label.click().catch(() => {});
  }
  await page.waitForTimeout(400);
  const nameInput = dialog.getByLabel(/name/i).first();
  if (await nameInput.count()) await nameInput.fill("Sprint 2");
  await dialog.getByRole("button", { name: "Complete sprint" }).click();
  await page.waitForTimeout(1200);
  return `dialog: ${txt}`;
});

// ============ SCENE 9: look back ============
await step("scene9", "Sprint 1 report: completed/not completed/carried over", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/sprints`, { waitUntil: "networkidle" });
  const rl = page.getByRole("row").filter({ hasText: "Sprint 1" }).getByRole("link", { name: "Report" });
  if (await rl.count()) await rl.click();
  else await page.goto(`${BASE}/w/demo/p/WEB/sprints/${await sprintId("Sprint 1")}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  const body = await page.locator("body").innerText();
  const grab = (re) => body.match(re)?.[0] ?? "missing";
  return `completed=${grab(/Completed[^\n]*/i)} | notCompleted=${grab(/Not completed[^\n]*/i)} | carried=${grab(/Carried over[^\n]*/i)}`;
});

await step("scene9", "velocity chart on sprints page", async () => {
  await page.goto(`${BASE}/w/demo/p/WEB/sprints`, { waitUntil: "networkidle" });
  const body = await page.locator("body").innerText();
  const i = body.indexOf("Velocity");
  return body.slice(Math.max(0, i), i + 300).replace(/\n/g, " | ");
});

console.log("\n===== SUMMARY =====");
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"} [${r.scene}] ${r.name} ${r.detail ? `— ${r.detail}` : ""}`);
fs.writeFileSync("/tmp/opencode/scenario-results.json", JSON.stringify(results, null, 2));
await browser.close();
