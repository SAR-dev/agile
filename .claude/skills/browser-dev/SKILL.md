---

name: browser-dev
description: How to launch and visually debug this app in a browser with seeded/demo data, and how to drive Playwright/Chromium yourself to screenshot pages (desktop/mobile, en/ja) and probe layout bugs. Use this skill whenever you need to start the dev server, sign in locally, look at a page, check a UI change by eye, take screenshots, debug overflow/overlap/hit-testing, or run a single e2e spec — i.e. any browser-based verification beyond reading code.
---

# Browser dev: launch, seeded sign-in, Playwright screenshots

Commands first. Everything below is verified against this repo (`package.json`, `.env.example`, `playwright.config.ts`, `e2e/`, `scripts/screenshots.ts`, `db/seed.ts`). For test-writing rules see the `testing` skill; for what the UI should look like see `design-system`.

## 1. Start the stack

Prerequisites: Node 22+, pnpm 10 (`corepack enable`), Docker (for Postgres/Mailpit/RustFS). Copy `.env.example` to `.env` on a fresh checkout (`.env` already exists in the usual dev env), then either:

```bash
# Option A — full Docker stack (app in a container; good for e2e/screenshots as-is)
bash scripts/dev-up.sh        # Postgres, RustFS, Mailpit, app (dev profile)
pnpm install                  # once, for host-side tooling
pnpm migrate && pnpm seed     # demo data into the dev DB (host port 55432)

# Option B — host dev server against the local containers (good while editing; hot reload)
bash scripts/dev-up.sh        # containers only needed for Postgres/Mailpit/RustFS
pnpm migrate && pnpm seed
pnpm dev                      # next dev --port 4000
```

Do not run both on port 4000 at once. `pnpm dev` alone is not enough on a fresh checkout — it needs Postgres up and the demo data seeded.

Ports (host defaults):

| Port  | Service                       | Notes                                                                                             |
| ----- | ----------------------------- | ------------------------------------------------------------------------------------------------- |
| 4000  | App                           | `pnpm dev`; `APP_URL=http://localhost:4000`                                                       |
| 55432 | Postgres (host) → 5432        | `DATABASE_URL=postgres://postgres:dev@localhost:55432/app`; tests use `app_test` on the same port |
| 11025 | Mailpit SMTP (host) → 1025    | `SMTP_PORT=11025` — mail _sending_, not the UI                                                    |
| 11125 | Mailpit HTTP/UI (host) → 8025 | Read codes here; `MAILPIT_URL` default `http://127.0.0.1:11125`                                   |
| 9000  | RustFS (S3)                   | `RUSTFS_ENDPOINT=http://localhost:9000`                                                           |

Health check (also proves DB connectivity — `/api/health` runs `SELECT 1` and returns 503 if Postgres is unreachable):

```bash
curl -fs http://localhost:4000/api/health
```

## 2. Sandbox rule: server + browser test in ONE shell command

In some agent sandboxes a background process dies when the tool call returns. Do not start `pnpm dev` in one call and screenshot in the next. Start the server, wait for health, run the script, and kill the server — all in the same command:

```bash
pnpm dev > /tmp/opencode/dev.log 2>&1 &
DEV=$!; trap 'kill $DEV 2>/dev/null' EXIT
for i in $(seq 1 60); do curl -fs http://localhost:4000/api/health >/dev/null && break; sleep 2; done
node shot.mjs        # your Playwright script, from repo root
# trap kills the dev server when the shell exits
```

First check whether a server is already running (it may be — in this environment `curl` to `/api/health` returned 200 before anything was started). If health already passes, reuse it and just run `node shot.mjs`: two `next dev` instances cannot share one project (see `scripts/screenshots.ts`), and a second one will fail on the port anyway.

## 3. Seeded data and sign-in

`pnpm seed` (`db/seed.ts`, idempotent) creates:

- Workspace `demo` ("Demo Workspace"), project `DEMO`, issues DEMO-1…3, a planned + a completed sprint, wiki space `DOCS` with a "Welcome" page.
- Users: `owner@example.test` (workspace owner), `member@example.test`, `viewer@example.test` (both ordinary members; "viewer" is only a name).

Sign-in is invitation-only, passwordless: a 6-digit code is emailed. Three ways in, fastest first:

1. **Real flow via Mailpit** (what a human sees): open http://localhost:11125, request a code for `owner@example.test` at `/login`, read it from Mailpit (HTTP API: `GET http://127.0.0.1:11125/api/v1/messages?limit=1`, as in `e2e/login.spec.ts`), or from the UI. Note the code travels app → worker (pg-boss) → SMTP → Mailpit, so allow up to ~30s. The landing page lands you in the `demo` workspace.
2. **Direct DB-inserted code** (what agents should use; `e2e/helpers.ts` `signInAs`, same pattern in `scripts/screenshots.ts`): insert a login code `424242` for the email into `login_codes` (hash via `codeHash(email, code)` from `lib/auth/crypto`), then `POST /api/auth/verify-code` with `{ email, code: "424242" }` and header `Origin: <baseURL>`. `424242` is a test fixture only, never a production credential. The e2e helpers refuse non-local databases (`e2e/db-guard.ts`) — keep it that way, never run fixture SQL against a non-local DB without `E2E_ALLOW_DB=1` on a trusted isolated instance.
3. **Reuse an e2e helper**: `signIn(context, baseURL)` in `e2e/helpers.ts` does (2) for `owner@example.test`.

Rate limits: repeated sign-ins can exhaust the login-code budget. E2E global setup clears `login:%`/`verify:%` counters (`e2e/global-setup.ts`); the helpers also clear `verify:ip:` buckets. If sign-in suddenly fails locally, clear those rows in the _dev_ DB.

## 4. `/showcase` — no login, no seeded rows needed

http://localhost:4000/showcase is the component catalogue: every `components/ui` component, board/issue/wiki/auth/settings/system demos, rendered from in-file fixtures (`app/showcase/demo-issue-data.ts`) and client components. It needs a running server but **no sign-in and no seeded data**, so it is the fastest visual check for component/style work. Sections are `<section data-showcase-section>` blocks with an `<h2>` title (en titles include "Buttons", "Fields", "Issue card", "Table", "Overlays", …). Two `next dev` notes: it is a client page, so first paint may stream — wait for `[aria-busy]` to clear before screenshotting (pattern in `scripts/screenshots.ts`).

## 5. Playwright/Chromium screenshots and probes

Use the repo's own `playwright` devDependency (already installed; `chromium.launch()` works headless here — verified). Write the script in the repo root, run it with plain `node`, delete it afterwards (or keep agent scripts in `/tmp/opencode/` — but then imports won't resolve, so run from repo root and clean up). Minimal pattern — desktop+mobile × en+ja, section-by-section:

```js
// shot.mjs — run from repo root: node shot.mjs  (server must be on :4000, see §2)
import { chromium } from "playwright";

const BASE = "http://localhost:4000";
const browser = await chromium.launch({ headless: true });

for (const [name, viewport, extra] of [
  ["desktop", { width: 1280, height: 950 }, {}],
  ["mobile", { width: 390, height: 844 }, { isMobile: true, hasTouch: true }],
]) {
  for (const locale of ["en", "ja"]) {
    const ctx = await browser.newContext({
      viewport,
      locale: locale === "ja" ? "ja-JP" : "en-US",
      reducedMotion: "reduce",
      ...extra,
    });
    // App locale: NEXT_LOCALE cookie (values "en"/"ja" — i18n/config.ts).
    // Signed-in users' stored setting wins over the cookie; /showcase has no user.
    await ctx.addCookies([{ name: "NEXT_LOCALE", value: locale, domain: "localhost", path: "/" }]);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/showcase`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => document.querySelectorAll('[aria-busy="true"]').length === 0).catch(() => {});

    // One screenshot per showcase section (locale-independent locator):
    const sections = page.locator("[data-showcase-section]");
    for (let i = 0; i < (await sections.count()); i++) {
      const s = sections.nth(i);
      await s.scrollIntoViewIfNeeded();
      await s.screenshot({ path: `/tmp/opencode/showcase-${name}-${locale}-${String(i).padStart(2, "0")}.png` });
    }
    // …or by heading in English: page.getByRole("heading", { name: "Buttons" })
    await page.screenshot({ path: `/tmp/opencode/showcase-${name}-${locale}-full.png`, fullPage: true });
    await ctx.close();
  }
}
await browser.close();
```

Then **read the PNGs back** (`read` tool on the image) — a screenshot you didn't look at proves nothing.

Variants worth knowing:

- **Element shot:** `await page.locator("…").screenshot({ path })` — auto-scrolls to the element. Prefer role/label locators (`getByRole`, `getByLabel`) over CSS.
- **Full page:** `page.screenshot({ fullPage: true })` (what `scripts/screenshots.ts` uses for every app route).
- **Signed-in pages:** create the session first (§3 option 2), then reuse the same context. For most routes the repo already has this: `pnpm screenshots` seeds, logs in, and captures all documented routes (desktop 1280×900; `SCREENSHOT_VIEWPORT=mobile` for 390×844, `SCREENSHOT_ONLY=board` to filter, `SCREENSHOT_BASE_URL=http://localhost:4000` to reuse a running server instead of spawning one on 3100). Output: `screenshots/{desktop,mobile}/*.png` + `report.json`.
- **Touch emulation:** context `{ isMobile: true, hasTouch: true }` (as in `scripts/screenshots.ts`).
- **Reduced motion:** context `{ reducedMotion: "reduce" }`, or per-page `page.emulateMedia({ media: "screen", reducedMotion: "reduce", colorScheme: "light" })`. The app's `prefers-reduced-motion` CSS block should neutralise motion — emulate it to confirm nothing animates/overlaps.
- **Layout probes** (run before guessing from pixels):

```js
// Horizontal overflow: >0 means something sticks out sideways.
console.log(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));

// Hit-testing: what element is actually on top at a point (sticky nav? dev badge?)
console.log(
  await page.evaluate(
    ([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return el ? `${el.tagName}.${el.className}` : null;
    },
    [640, 200],
  ),
);
```

- **Browser download unavailable?** First try `pnpm exec playwright install chromium` (documented in `README.md`). Only if the download itself is impossible, fall back to `playwright-core` + `@sparticuz/chromium` in a scratch dir outside the repo — that is not a repo dependency; do not add it to `package.json`.

## 6. Tests (single-spec commands)

```bash
pnpm test                                             # Vitest: unit + integration (tests/**/*.test.ts)
pnpm vitest run tests/path/to/file.test.ts            # single test file
pnpm e2e                                              # full Playwright suite; the testing skill has the prod-build environment recipe
pnpm exec playwright test e2e/login.spec.ts           # single spec
pnpm exec playwright test e2e/login.spec.ts -g "sign in with an email code"   # single test by title
```

- `pnpm test` needs Postgres `app_test` at `TEST_DATABASE_URL` (default `postgres://postgres:dev@localhost:55432/app_test`). Global setup (`tests/global-setup.ts`) applies migrations if the `users` table is missing. Never point it at the dev `app` database.
- `pnpm e2e` needs the seeded dev stack running: app on `localhost:4000`, demo data, Mailpit for `login.spec.ts` (most other specs sign in via DB-inserted codes and don't need Mailpit). Override with `DATABASE_URL` / `MAILPIT_URL=http://127.0.0.1:<port>` when ports differ. E2E runs Chromium only by default (`E2E_WEBKIT=1` adds WebKit smoke specs, which need an HTTPS base URL).

## 7. Visual-check checklist

- [ ] Both widths: 1280px desktop and 390px mobile (touch) — layout, wrapping, tap targets.
- [ ] Both locales: `en` and `ja` (`NEXT_LOCALE` cookie). Japanese changes line breaks, button widths, and overflow behaviour (see `design-system`); a page that fits in English may not in Japanese.
- [ ] Reduced motion on: no animation should be visible or break layout.
- [ ] Ignore in screenshots: the Next.js dev badge (bottom-left in `pnpm dev`) and any sticky-nav overlap at the very top of a section shot — scroll a little and re-shoot rather than "fixing" the app for them. Use `elementFromPoint` (§5) to confirm it's the badge/nav before dismissing a real overlap.
- [ ] No horizontal overflow at either width (probe in §5 returns 0), no `[aria-busy]` skeletons left in captures.
- [ ] Component changed? It must appear on `/showcase` first (see `design-system`), then in the real page (seeded sign-in), then `pnpm biome check --write .`, `pnpm tsc --noEmit`, `pnpm build` (see `testing`).

## 8. Troubleshooting (observed in this repo)

- **Port 4000 already in use / second `next dev` fails:** a server is already running. Check `curl -fs http://localhost:4000/api/health`; if 200, reuse it (§2). Two instances cannot share one project directory.
- **Health returns 503 or the page 500s:** Postgres is down or `DATABASE_URL` is wrong — `/api/health` does `SELECT 1`, so 503 means DB, not app. Check the stack (`bash scripts/dev-up.sh`) and `.env` port (55432 host vs 5432 inside Compose).
- **Edits not showing:** `pnpm dev` hot-reloads; if a screenshot looks stale, hard-reload in the script (`page.reload()`) and wait for `networkidle` + no `[aria-busy]`. If you are on Option A (Docker app), host edits are _not_ live — use Option B.
- **Login code never arrives:** you are probably reading the wrong Mailpit port — SMTP is 11025, the HTTP API/UI is 11125. Or the worker isn't running (the code is sent by the pg-boss worker). The repo's own specs poll Mailpit for up to 30s (`e2e/login.spec.ts`) — do the same, don't screenshot after 2s.
- **Sign-in rate-limited after many runs:** clear `login:%`/`verify:%` rows from `rate_limits` in the dev DB (what `e2e/global-setup.ts` does), or use the DB-inserted-code flow (§3.2).
- **Build/prerender log noise about Postgres DNS:** harmless in local builds when the DB host only resolves inside Compose; judge the build by its exit code and `/api/health`, not by log lines.
- **Single e2e spec:** `pnpm exec playwright test e2e/<spec>` (§6) — much faster than the full suite, and `global-setup` still clears login rate limits first.
