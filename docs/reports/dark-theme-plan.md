# Dark theme implementation plan

**Repository:** SAR-dev/agile, branch `develop`
**Date:** 24 December 2026
**Status:** Proposal. No code has been changed.

## Decide this first

The project currently excludes dark mode on purpose. The rule appears in `docs/architecture.md`, `docs/decisions.md`, `docs/features.md`, `CLAUDE.md`, `app/globals.css`, the `design-system` and `project-conventions` skills, and both pull request templates. Whoever owns that decision should reverse it before work starts. Otherwise coding agents and reviewers will reject the changes.

## Approach

The starting point is good. Colours are mostly CSS variables in `app/globals.css`, so dark mode is largely a second set of values. Components should need **no `dark:` classes**, and that rule can stay.

- **Choices:** Light, Dark and System.
- **Switching:** `data-theme="light|dark|system"` on `<html>`, rendered by the server.
- **System:** handled by a `prefers-color-scheme` media query, so no script runs and the page does not flash.

```css
:root { color-scheme: light; /* existing values */ }

:root[data-theme="dark"] { color-scheme: dark; /* dark values */ }

@media (prefers-color-scheme: dark) {
  :root[data-theme="system"] { color-scheme: dark; /* same dark values */ }
}
```

The dark values appear twice. Add a test that fails if the two blocks differ. CSS `light-dark()` would avoid the repetition, but needs newer browsers.

## Phases

### Phase 1: Tokens

Nothing visible changes, because nothing sets `data-theme="dark"` yet.

1. **Add tokens for surfaces that must not invert.**
   - `--overlay`: `dialog.tsx`, `alert-dialog.tsx` and `sheet.tsx` use `bg-foreground/20` or `/30`. In dark mode this would wash the page out with a light veil.
   - `--lightbox` and `--lightbox-foreground`: `lightbox.tsx` uses `bg-foreground text-background`, so it would turn light.
2. **Review other `bg-foreground` uses** in the marketing graphics and `label-color-picker.tsx`. Placeholder bars can invert. The code box in `story-scenes.tsx` needs a visual check.
3. **Add the dark values.** Draft below.
4. **Fix branding.** `brandColorCss()` in `lib/branding.ts` mixes the custom colour with white and black. Emit separate dark rules that lighten `--primary` and mix `--primary-subtle` with the dark background. A custom colour can have poor contrast on dark surfaces, so calculate `--primary-foreground` too. The dark rules must beat the current `html:root` override.

#### Draft dark palette

| Token | Value |
|---|---|
| `--background` | `#1b1916` |
| `--card`, `--popover` | `#24211d` |
| `--sidebar`, `--muted` | `#201e1a` |
| `--rail`, `--accent`, `--secondary` | `#302c26` |
| `--foreground` | `#ece7de` |
| `--muted-foreground` | `#a89e91` |
| `--border` / `--border-strong` | `#3a352e` / `#4a443b` |
| `--input` | `#7d7467` |
| `--primary` / `--primary-foreground` | `#4fc3b5` / `#0c201d` |
| `--primary-subtle` / `--primary-strong` | `#17332f` / `#7fd6ca` |
| `--destructive` / `--destructive-foreground` | `#f07a6f` / `#2a0d0a` |
| `--danger-subtle` / `--danger-strong` | `#43201c` / `#f7aaa2` |
| Status todo (bg / fg) | `#35302a` / `#d5ccbd` |
| Status progress (bg / fg) | `#1e2c47` / `#a8c5fa` |
| Status done (bg / fg) | `#17362b` / `#8fd9bb` |
| `--highlight` | `#5a4a12` |

The main text pairs in this draft were calculated at 5.2:1 or higher, and the input border at 3.5:1 on cards. Still to define and check: panel, avatar, type, priority, status bar, ring and remaining sidebar tokens. A designer should approve the result.

### Phase 2: Preference and rendering

1. Add `theme` to `user_settings`, using an enum of `light`, `dark` and `system`, with a generated migration.
2. Add a `theme` cookie for signed-out pages, following the locale pattern in `app/actions/locale.ts`. The stored setting wins once signed in. Refresh the cookie at sign-in and on change.
3. In `app/layout.tsx`, set `data-theme` on `<html>`. Validate the cookie and fall back to the default.
4. Set `themeColor` in `generateViewport()` to match. For System, provide both media variants. Decide whether dark mode uses the brand colour or the dark background here.
5. Add the control to Account → Profile (`profile-form.tsx`, `lib/preferences/service.ts`, `app/actions/preferences.ts`), with strings in `en.json` and `ja.json`. Apply the change immediately.

Keep the default at **Light** until phase 4 passes. Then decide whether to move the default to System.

### Phase 3: Parts that CSS variables do not reach

| Area | Work |
|---|---|
| Toasts (`ui/sonner.tsx`) | Replace the fixed `theme="light"`. |
| Excalidraw (`sketch-canvas.tsx`) | Pass the active theme. Keep exports light. |
| Saved sketches (`sketch-block.tsx`) | Keep `bg-white`, because the saved SVGs have a white background. |
| Mermaid (`code-blocks.ts`) | Choose `neutral` or `dark`, and redraw when the theme changes. |
| PlantUML (`plantuml-style.ts`) | It already reads tokens. Redraw and clear any cached image on theme change. |
| Text highlights (`toolbar.tsx`, `highlight.ts`) | Stored colours are pastels. Give highlighted text a dark foreground in dark mode. Do not rewrite stored content. |
| Code highlighting (`globals.css`) | Check the `.hljs-*` colours and tokenise any that are fixed. |
| Video player | Black backgrounds can stay. Check the Vidstack controls. |
| `global-error.tsx` | Inline colours. Add a small embedded media query. It can follow System only. |
| `public/offline.html` | Add a media query. Update the service worker cache version if needed. |
| Print view (`app/print/…`) | Force light, including printing from any other page with `@media print`. |
| Logos, QR code, project icons | Check transparent images on dark surfaces. Keep the QR code on white. |

Theme changes need one shared hook, such as `useResolvedTheme()`, that reports light or dark, including live operating system changes under System. The toast, sketch and diagram code should all use it.

Leave emails and the social preview image light.

### Phase 4: Verification

- Add a theme switch to `/showcase` and review every component there.
- Add a unit test for token parity: every colour token in light has a dark value.
- Add contrast tests for the text and background pairs.
- Add Playwright screenshots in both themes for board, issue panel, backlog, wiki read and edit, meetings, admin and sign-in.
- Check at 1280px and 390px, in English and Japanese.
- Check focus rings, disabled states, shadows on popovers, charts, drag previews, skeletons and the announcement banner.
- Test each choice against each operating system setting, signed in and signed out, and watch for a flash on first load.

### Phase 5: Documentation and rules

Update every file listed under "Decide this first". Replace "light only" with "use tokens only; every new colour token needs a light and a dark value; no `dark:` classes and no raw hex". Update the user guide and both languages.

## Suggested pull requests

| PR | Contents | Size |
|---|---|---|
| 1 | Decision record, overlay and lightbox tokens | Small |
| 2 | Dark palette, branding, parity and contrast tests, showcase switch | Medium |
| 3 | Migration, cookie, layout, profile control | Medium |
| 4 | Editors, diagrams, toasts, standalone pages | Large |
| 5 | Screenshots, fixes, documentation, default setting | Medium |

Release the profile control only after PR 4. PR 3 can sit behind a flag until then.

## Open questions

1. Should the default be Light or System once it is ready?
2. Should the landing page and public docs follow the theme?
3. Do signed-out visitors need their own toggle, or is the operating system setting enough?
4. Should branded installations be able to set a separate dark colour?
