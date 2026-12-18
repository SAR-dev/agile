# TODO

Source: `sidenav-rework.md` (shell navigation rework). Decisions in its section 12 are still open unless noted.

## Done

- [x] Workspace switcher icon at the bottom of the rail, opens the workspace list (`/w`)

## Small and independent (done)

- [x] Rail and sidebar stick to the top (`sticky top-0 h-dvh`), footer items stay pinned (section 5)
- [x] Top bar drops the redundant workspace crumb (section 2)
- [x] Static project header in the sidebar, remove `ProjectSwitcher` (section 3, Q5)
- [x] Reports item in the rail (section 6, Q6)
- [x] Remove the "Workspace" back link from the Settings sidebar (section 9)

## Larger

- [x] Per-area sidebars, delete the shared fallback (section 4, Q3, Q4). Home, Reports, Projects and Search have no sidebar until section 7; Notifications lists its filters (Q3 and Q4 defaults taken)
- [ ] Blank white page when opening a wiki page: reproduce and fix first (section 11, Q13)
- [ ] Sign-out button becomes a user menu, drop the rail avatar (section 8, Q9, Q10)
- [ ] Wiki cards as real links, all spaces in the wiki sidebar, one pages list (section 10, Q11)
- [ ] Home and Reports show one view at a time, view list in the sidebar (section 7, Q2, Q8)
- [x] Workspace icon instead of initials tile (section 1, Q1). Option B with preset glyphs and initials fallback; image upload is not built
