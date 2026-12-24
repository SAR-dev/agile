export type PaletteAction = { id: string; label: string; hint?: string; run: () => void };

type PaletteActionDeps = {
  /** `useTranslations("shell")` for the current locale. */
  t: (key: string) => string;
  base: string;
  goProject: (suffix: string) => void;
  go: (path: string) => void;
  closePalette: () => void;
  openCreate: () => void;
};

/**
 * The command palette's global actions: create, then every destination with
 * its `G` chord hint. Extracted from CommandCenter so that component stays
 * under the size ratchet; navigation is injected rather than closed over.
 */
export function buildPaletteActions({ t, base, goProject, go, closePalette, openCreate }: PaletteActionDeps): PaletteAction[] {
  return [
    {
      id: "new-ticket",
      label: t("newTicket"),
      hint: "C",
      run: () => {
        closePalette();
        openCreate();
      },
    },
    {
      id: "board",
      label: t("goToBoard"),
      hint: "G B",
      run: () => {
        closePalette();
        goProject("board");
      },
    },
    {
      id: "backlog",
      label: t("goToBacklog"),
      run: () => {
        closePalette();
        goProject("backlog");
      },
    },
    {
      id: "tickets",
      label: t("goToTickets"),
      hint: "G I",
      run: () => {
        closePalette();
        goProject("tickets");
      },
    },
    {
      id: "epics",
      label: t("goToEpics"),
      hint: "G E",
      run: () => {
        closePalette();
        goProject("epics");
      },
    },
    {
      id: "sprints",
      label: t("goToSprints"),
      hint: "G S",
      run: () => {
        closePalette();
        goProject("sprints");
      },
    },
    {
      id: "roadmap",
      label: t("goToRoadmap"),
      hint: "G R",
      run: () => {
        closePalette();
        goProject("roadmap");
      },
    },
    {
      id: "wiki",
      label: t("goToWiki"),
      hint: "G W",
      run: () => {
        closePalette();
        go(`${base}/wiki`);
      },
    },
    {
      id: "search",
      label: t("goToSearch"),
      hint: "/",
      run: () => {
        closePalette();
        go(`${base}/search`);
      },
    },
    {
      id: "dashboard",
      label: t("goToDashboard"),
      hint: "G D",
      run: () => {
        closePalette();
        go(`${base}/dashboard`);
      },
    },
    {
      id: "notifications",
      label: t("goToNotifications"),
      hint: "G N",
      run: () => {
        closePalette();
        go(`${base}/notifications`);
      },
    },
    {
      id: "reports",
      label: t("goToReports"),
      run: () => {
        closePalette();
        go(`${base}/reports`);
      },
    },
    {
      id: "projects",
      label: t("goToProjects"),
      run: () => {
        closePalette();
        go(`${base}/projects`);
      },
    },
    {
      id: "home",
      label: t("goToHome"),
      hint: "G H",
      run: () => {
        closePalette();
        go(base);
      },
    },
  ];
}
