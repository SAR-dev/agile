---

name: better-icons
description: Find icons for this project. Search 200+ icon libraries (Iconify) with the `better-icons` CLI, then implement with `lucide-react` following the Warm Paper design rules. Use whenever choosing, replacing or auditing an icon in this repo, or when the user asks "what icon should I use for X?".
---

# Better icons (find icons in this project)

Discovery tool from https://github.com/better-auth/better-icons (MIT, wraps `https://api.iconify.design`). It searches 200+ icon libraries and retrieves SVGs. In this repo it is the **search/discovery** step; the **implementation** stays on the project's icon conventions below.

## Project icon rules (read before using any result)

1. **`lucide-react` is the icon library.** Icons are imported components (`import { Home } from "lucide-react";`), never raw SVG files. If a good match exists in `lucide` (search with `--prefix lucide` first), use it.
2. Only if nothing in lucide fits may you pull an SVG from another collection (`better-icons get <prefix:name>`). In that case inline it as a small component in `components/ui/icons/` (create if needed), sized with `size-4` like the rest, colored with `currentColor` (design tokens only — never raw hex).
3. Icon sizing follows the `design-system` skill: `size-4` in nav/shell, `size-4` in buttons, `aria-hidden="true"` unless it carries meaning, and every adjacent label goes through `next-intl`.
4. Use `currentColor` and design tokens so icons read in both light and dark themes.

## CLI

The CLI is the npm package `better-icons`. Install once on the machine:

```bash
npm install -g better-icons
```

(If it is not installed, prefix commands with `npx better-icons` instead.)

```bash
# Search icons (start here; narrow with --prefix)
better-icons search <query> --limit 10
better-icons search <query> --prefix lucide --limit 10   # project default library
better-icons search <query> --json | jq '.icons[0]'

# Get one icon's SVG (only if going outside lucide)
better-icons get <prefix:name>

# Batch download search results as SVG files (review before using)
better-icons search <query> -d ./icons/<name> --limit 16
```

Icon ID format is `prefix:name`, e.g. `lucide:home`, `mdi:arrow-right`. Other popular collections: `mdi`, `heroicons`, `tabler`, `ph`, `ri`, `solar`, `iconamoon`.

## Workflow

1. State what the icon must communicate (action vs. section vs. state).
2. `better-icons search "<concept>" --prefix lucide --limit 10` and pick the match whose name reads like the use case (`Settings`, not `Cog` if `Settings` exists).
3. Check the icon is not already used elsewhere for a different meaning (`grep` the repo for the lucide export) — one icon, one meaning per area of the app.
4. Implement with `lucide-react` + design tokens; run `pnpm biome ci .` and `pnpm tsc --noEmit` as usual.
