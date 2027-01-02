import { spawn } from "node:child_process";
import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, isNull } from "drizzle-orm";
import { chromium } from "playwright";
import { SETTINGS_TABS } from "../app/w/[ws]/p/[key]/settings/tabs";
import { db } from "../db/index";
import { workspaceAiSettings } from "../db/schema/ai";
import { feedbackPosts } from "../db/schema/feedback";
import { loginCodes, users } from "../db/schema/identity";
import { notes } from "../db/schema/notes";
import { invites } from "../db/schema/workspaces";
import { seedBase } from "../db/seed";
import { SEED_EMAILS } from "../db/seed-ids";
import { codeHash, newToken, sha256Hex } from "../lib/auth/crypto";
import { DAY_PLAN_VIEWS } from "../lib/day-plan/view";
import { docSlugs } from "../lib/docs/site";
import { DEFAULT_HOME_VIEW, DEFAULT_REPORT_VIEW, HOME_VIEWS, REPORT_VIEWS } from "../lib/nav/views";
import { now } from "../lib/time";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.join(root, "screenshots", "desktop");
const port = Number(process.env.SCREENSHOT_PORT ?? 3100);
/** Comma-separated substrings: only capture routes containing one (local review runs). */
const only = (process.env.SCREENSHOT_ONLY ?? "")
  .split(",")
  .map((part) => part.trim())
  .filter(Boolean);
/** Reuse an already-running dev server (two `next dev` instances cannot share one project). */
const externalBaseUrl = process.env.SCREENSHOT_BASE_URL?.replace(/\/$/, "");
const baseUrl = externalBaseUrl ?? `http://localhost:${port}`;
const email = SEED_EMAILS.owner;
const adminEmail = SEED_EMAILS.admin;
const loginCode = "424242";
const inviteToken = "screenshot-invite-token";
export const FEEDBACK_POST_ID = "00000000-0000-4000-8000-0000000000f0";

/** URL-driven views of one page. Default views are captured by the bare route. */
const otherReportViews = REPORT_VIEWS.map((view) => view.id).filter((id) => id !== DEFAULT_REPORT_VIEW);

/** Every app page and URL-driven tab or view (see docs/user-guide.md), plus the component showcase. */
export const ROUTES: readonly string[] = [
  "/",
  "/docs",
  // Top-level docs only: the architecture guide parts share one page layout.
  ...docSlugs()
    .filter((slug) => !slug.includes("/"))
    .map((slug) => `/docs/${slug}`),
  "/showcase",
  "/login",
  `/login/code?email=${encodeURIComponent(email)}`,
  "/login/2fa",
  `/invite/${inviteToken}`,
  "/auth/magic/magic-demo-token",
  "/auth/magic/expired",
  "/account/profile",
  "/feedback",
  `/feedback/${FEEDBACK_POST_ID}`,
  "/account/security",
  "/account/workspaces",
  "/account/notifications",
  "/no-access",
  "/maintenance",
  "/500",
  "/w",
  "/w/demo",
  ...HOME_VIEWS.filter((view) => view !== DEFAULT_HOME_VIEW).map((view) => `/w/demo?view=${view}`),
  "/w/demo/projects",
  "/w/demo/search?q=DEMO-1",
  "/w/demo/notifications",
  "/w/demo/p/DEMO",
  "/w/demo/p/DEMO?view=overview",
  "/w/demo/p/DEMO/board",
  "/w/demo/p/DEMO/backlog",
  "/w/demo/p/DEMO/tickets",
  "/w/demo/p/DEMO/triage",
  "/w/demo/p/DEMO/epics",
  "/w/demo/p/DEMO/sprints",
  "/w/demo/p/DEMO/sprints/00000000-0000-4000-8000-000000000050",
  "/w/demo/p/DEMO/roadmap",
  "/w/demo/p/DEMO/releases",
  "/w/demo/p/DEMO/docs",
  "/w/demo/p/DEMO/calendar",
  "/w/demo/meetings",
  "/w/demo/day-plan",
  ...DAY_PLAN_VIEWS.filter((view) => view !== "mine").map((view) => `/w/demo/day-plan?view=${view}`),
  "/w/demo/people/00000000-0000-4000-8000-000000000002",
  "/w/demo/meetings/calendar",
  "/w/demo/meetings/places",
  "/w/demo/meetings/people",
  "/w/demo/meetings/new",
  "/w/demo/meetings/00000000-0000-4000-8000-000000000074",
  "/w/demo/meetings/00000000-0000-4000-8000-000000000074/edit",
  "/w/demo/p/DEMO/baselines",
  "/w/demo/dashboard",
  "/w/demo/reports",
  ...otherReportViews.map((view) => `/w/demo/reports?view=${view}`),
  "/w/demo/p/DEMO/reports",
  ...otherReportViews.map((view) => `/w/demo/p/DEMO/reports?view=${view}`),
  "/w/demo/p/DEMO/settings",
  ...SETTINGS_TABS.filter((tab) => tab !== "general").map((tab) => `/w/demo/p/DEMO/settings?tab=${tab}`),
  "/w/demo/tickets/DEMO-1",
  "/w/demo/wiki",
  "/w/demo/wiki/pages",
  "/w/demo/wiki/DOCS",
  "/w/demo/wiki/DOCS/pages",
  "/w/demo/wiki/DOCS/review",
  "/w/demo/wiki/DOCS/labels",
  "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071",
  "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071/edit",
  "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071/history",
  "/print/demo/DOCS/00000000-0000-4000-8000-000000000071",
  "/w/demo/wiki/DOCS/settings",
  "/w/demo/wiki/DOCS/settings/templates/00000000-0000-4000-8000-000000000090/edit",
  "/w/demo/settings",
  "/w/demo/settings/members",
  "/w/demo/settings/invites",
  "/w/demo/settings/statuses",
  "/w/demo/settings/types",
  "/w/demo/settings/places",
  "/w/demo/settings/tokens",
  "/w/demo/settings/webhooks",
  "/w/demo/settings/automations",
  "/w/demo/settings/git",
  "/w/demo/settings/workflows",
  "/w/demo/settings/storage",
  "/w/demo/settings/ai",
  "/admin",
  "/admin/users",
  "/admin/workspaces",
  "/admin/activity",
  "/admin/health",
  "/admin/announcements",
  "/admin/audit",
  "/admin/settings/images",
  "/admin/settings/video",
  "/admin/settings/virus-scan",
  "/admin/settings/reactions",
  "/w/demo/chat",
  "/notes",
];

const selectedRoutes =
  only.length > 0
    ? ROUTES.filter((route) => only.some((part) => (part === "ROOT" ? route.split("?")[0] === "/" : route.includes(part))))
    : ROUTES;

const EXPECTED_ERRORS: Record<string, number> = { "/500": 500 };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function prepareFixtures() {
  await seedBase();
  const [owner] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!owner) throw new Error(`Seed user ${email} is missing`);
  const [admin] = await db.select().from(users).where(eq(users.email, adminEmail)).limit(1);
  if (!admin) throw new Error(`Seed user ${adminEmail} is missing`);

  for (const address of [email, adminEmail]) {
    await db
      .update(loginCodes)
      .set({ usedAt: now() })
      .where(and(eq(loginCodes.email, address), isNull(loginCodes.usedAt)));
    await db.insert(loginCodes).values({
      email: address,
      codeHash: codeHash(address, loginCode),
      tokenHash: sha256Hex(newToken()),
      expiresAt: new Date(now().getTime() + 10 * 60 * 1000),
      createdAt: now(),
    });
  }

  await db
    .insert(invites)
    .values({
      workspaceId: "00000000-0000-4000-8000-000000000010",
      email: "invitee@example.test",
      role: "member",
      tokenHash: sha256Hex(inviteToken),
      invitedBy: owner.id,
      expiresAt: new Date(now().getTime() + 7 * 24 * 60 * 60 * 1000),
    })
    .onConflictDoNothing();

  // A feedback post so its detail page has something to show.
  await db
    .insert(feedbackPosts)
    .values({
      id: FEEDBACK_POST_ID,
      authorId: owner.id,
      kind: "feature",
      title: "Keyboard shortcut to star a project",
      body: "It would help to star the current project without opening the sidebar.",
    })
    .onConflictDoNothing();

  // A sample private note so the notes chapter shows the list and editor together.
  const [existingNote] = await db.select({ id: notes.id }).from(notes).where(eq(notes.userId, owner.id)).limit(1);
  if (!existingNote) {
    await db.insert(notes).values({
      userId: owner.id,
      title: "Welcome to your notes",
      bodyJson: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Personal notes stay private to you, outside every workspace." }] },
          { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Formatting you can use" }] },
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [{ type: "paragraph", content: [{ type: "text", text: "Headings, lists, quotes and code blocks" }] }],
              },
              { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Tables, panels and links" }] }] },
            ],
          },
          { type: "paragraph", content: [{ type: "text", text: "Drag the grip in the list to change the order." }] },
        ],
      },
      bodyText:
        "Personal notes stay private to you, outside every workspace. Formatting you can use Headings, lists, quotes and code blocks Tables, panels and links Drag the grip in the list to change the order.",
      rank: "a0",
    });
  }

  // The project chat page is only available when the workspace has enabled an AI server.
  await db
    .insert(workspaceAiSettings)
    .values({
      workspaceId: "00000000-0000-4000-8000-000000000010",
      baseUrl: `${baseUrl}/api/mock/ai/v1`,
      model: "mock-model",
      enabled: true,
      createdBy: owner.id,
      updatedBy: owner.id,
    })
    .onConflictDoUpdate({
      target: workspaceAiSettings.workspaceId,
      set: { baseUrl: `${baseUrl}/api/mock/ai/v1`, model: "mock-model", enabled: true, updatedBy: owner.id, updatedAt: now() },
    });
}

async function waitForServer(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await sleep(1000);
  }
  throw new Error(`Server did not become ready at ${baseUrl}`);
}

export function filename(route: string, index: number) {
  const [pathname = "", query] = route.split("?");
  const params = new URLSearchParams(query);
  // Tabs and views share a path, so their name goes into the file name.
  const slug =
    [pathname, params.get("tab"), params.get("view")]
      .filter(Boolean)
      .join("-")
      .replace(/^\//, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "root";
  return `${String(index).padStart(2, "0")}-${slug}.png`;
}

async function main() {
  await mkdir(outputDir, { recursive: true });
  for (const file of await readdir(outputDir)) {
    if (file.endsWith(".png") || file === "report.json") await unlink(path.join(outputDir, file));
  }
  await prepareFixtures();

  // Spawn the Next CLI via node directly: `pnpm`/`next` shims are not directly
  // spawnable on Windows (.cmd) and the binary path works everywhere.
  const server = externalBaseUrl
    ? null
    : spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "dev", "--port", String(port)], {
        cwd: root,
        env: { ...process.env, APP_URL: baseUrl },
        // detached puts the child in its own process group (killed as a group on Unix);
        // on Windows it would also pop a console window, so only use it there when hidden.
        detached: process.platform !== "win32",
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
  let serverLog = "";
  server?.stdout?.on("data", (chunk: Buffer) => {
    serverLog += chunk.toString();
  });
  server?.stderr?.on("data", (chunk: Buffer) => {
    serverLog += chunk.toString();
  });

  try {
    await waitForServer();
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
    });

    const login = await context.request.post(`${baseUrl}/api/auth/verify-code`, {
      data: { email, code: loginCode },
      headers: { Origin: baseUrl },
    });
    if (!login.ok()) throw new Error(`Could not create screenshot session: ${await login.text()}`);

    // System admins hold no workspace membership, so /admin/* needs its own session.
    const adminContext = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
    });
    const adminLogin = await adminContext.request.post(`${baseUrl}/api/auth/verify-code`, {
      data: { email: adminEmail, code: loginCode },
      headers: { Origin: baseUrl },
    });
    if (!adminLogin.ok()) throw new Error(`Could not create system-admin screenshot session: ${await adminLogin.text()}`);
    const adminPage = await adminContext.newPage();

    const page = await context.newPage();
    // The print view opens the print dialog as soon as it renders.
    await page.addInitScript(() => {
      window.print = () => undefined;
    });
    // The marketing landing page only renders for signed-out visitors (signed-in
    // users are redirected to their workspaces), so capture "/" without a session.
    const landingContext = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
    });
    const landingPage = await landingContext.newPage();
    const results: { route: string; file: string; status: number }[] = [];
    const failures: { route: string; error: string }[] = [];

    for (const [index, route] of selectedRoutes.entries()) {
      console.log(`[${index + 1}/${selectedRoutes.length}] ${route}`);
      const capturePage = route.startsWith("/admin") ? adminPage : route.split("?")[0] === "/" ? landingPage : page;
      try {
        const response = await capturePage.goto(`${baseUrl}${route}`, { waitUntil: "networkidle", timeout: 120_000 });
        // Let streaming segments finish so skeletons don't leak into captures.
        await capturePage
          .waitForFunction(() => document.querySelectorAll('[aria-busy="true"]').length === 0, undefined, { timeout: 15_000 })
          .catch(() => undefined);
        await capturePage.waitForTimeout(300);
        const file = filename(route, index);
        await capturePage.screenshot({ path: path.join(outputDir, file), fullPage: true });
        results.push({ route, file, status: response?.status() ?? 0 });
      } catch (error) {
        failures.push({ route, error: error instanceof Error ? error.message : String(error) });
      }
    }

    await writeFile(path.join(outputDir, "report.json"), JSON.stringify({ results, failures }, null, 2));
    console.table(results.map(({ route, status, file }) => ({ route, status, file })));
    if (failures.length) console.error("Failed routes:", failures);
    console.log(`Screenshots written to ${path.relative(root, outputDir)} (${results.length}/${selectedRoutes.length})`);
    await browser.close();
    if (failures.length || results.some((row) => row.status >= 400 && row.status !== (EXPECTED_ERRORS[row.route] ?? 0))) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    console.error(serverLog.slice(-4000));
    process.exitCode = 1;
  } finally {
    if (server?.pid) {
      try {
        if (process.platform === "win32") {
          // Negative-pid process-group kill is not supported on Windows; kill the tree instead.
          spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" }).on("error", () => {});
        } else {
          process.kill(-server.pid, "SIGTERM");
        }
      } catch {
        // Already stopped.
      }
    }
  }
}

// Only run when executed directly; tests import ROUTES.
if (process.argv[1]?.endsWith("screenshots.ts")) void main();
