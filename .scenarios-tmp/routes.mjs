import { BASE, signIn, resetDb } from "./scen-lib.mjs";
import pg from "pg";

const DB = "postgres://postgres:dev@127.0.0.1:55433/app_e2e";
const q = async (s, p = []) => { const c = new pg.Pool({ connectionString: DB }); const r = await c.query(s, p); await c.end(); return r.rows; };

await resetDb();
const r = q("select p.key,count(*)::int as n from tickets t join projects p on p.id=t.project_id group by p.key");
const login = await signIn();
const page = login.page;
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
page.on("response", (res) => { if (res.status() >= 500) errors.push(`${res.status()} ${res.url()}`); });

const routes = [
  "/w/demo", "/w/demo/p/DEMO/board", "/w/demo/p/DEMO/backlog", "/w/demo/p/DEMO/tickets",
  "/w/demo/p/DEMO/epics", "/w/demo/p/DEMO/roadmap", "/w/demo/p/DEMO/releases", "/w/demo/p/DEMO/sprints",
  "/w/demo/p/DEMO/reports", "/w/demo/p/DEMO/insights", "/w/demo/p/DEMO/calendar",
  "/w/demo/p/DEMO/settings", "/w/demo/p/DEMO/triage", "/w/demo/p/DEMO/baselines",
  "/w/demo/settings", "/w/demo/settings/members", "/w/demo/settings/types", "/w/demo/settings/statuses",
  "/w/demo/settings/tokens", "/w/demo/settings/webhooks", "/w/demo/settings/automations", "/w/demo/settings/ai",
  "/w/demo/wiki", "/w/demo/wiki/DOCS", "/w/demo/wiki/DOCS/pages", "/w/demo/wiki/DOCS/labels",
  "/w/demo/wiki/DOCS/review", "/w/demo/wiki/DOCS/settings",
  "/w/demo/meetings", "/w/demo/meetings/new", "/w/demo/meetings/calendar",
  "/w/demo/chat", "/w/demo/day-plan", "/w/demo/team-now", "/w/demo/todos",
  "/w/demo/reports", "/w/demo/search", "/w/demo/activity", "/notes",
  "/account", "/account/notifications", "/account/profile",
];

const pageRows = await q("select id from pages limit 1");
const tix = await q("select t.number,p.key from tickets t join projects p on p.id=t.project_id order by t.number limit 3");
for (const t of tix) routes.push(`/w/demo/tickets/${t.key}-${t.number}`);
if (pageRows[0]) routes.push(`/w/demo/wiki/DOCS/${pageRows[0].id}`);

for (const route of routes) {
  const res = await page.goto(BASE + route, { waitUntil: "networkidle", timeout: 30000 }).catch(e => ({ status: () => "ERR:" + e.message.slice(0, 80) }));
  const txt = await page.locator("body").innerText().catch(() => "");
  const bad = txt.includes("Application error") || txt.includes("Internal Server Error") || txt.includes("Something went wrong") || (typeof res.status === "function" && res.status() >= 500);
  if (bad) console.log("BAD ROUTE", route, res.status?.(), txt.slice(0, 200).replace(/\n/g, " | "));
  else console.log("OK", route, res.status?.(), txt.length);
}
console.log("ERRORS", errors.length, [...new Set(errors)].slice(0, 20));
await login.browser.close();
