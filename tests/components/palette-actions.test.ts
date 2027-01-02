import { describe, expect, it, vi } from "vitest";
import { buildPaletteActions } from "@/components/shell/palette-actions";
import en from "@/messages/en.json";

function setup() {
  const t = (key: string) => (en.shell as Record<string, string>)[key] ?? key;
  const deps = {
    t,
    base: "/w/acme",
    goProject: vi.fn(),
    go: vi.fn(),
    closePalette: vi.fn(),
    openCreate: vi.fn(),
  };
  return { ...deps, actions: buildPaletteActions(deps) };
}

describe("buildPaletteActions", () => {
  it("lists every global destination with its translated label and chord hint", () => {
    const { actions, t } = setup();
    expect(actions.map((action) => action.id)).toEqual([
      "new-ticket",
      "board",
      "backlog",
      "tickets",
      "epics",
      "sprints",
      "roadmap",
      "wiki",
      "search",
      "dashboard",
      "notifications",
      "reports",
      "projects",
      "home",
    ]);
    expect(actions.map((action) => action.hint)).toEqual([
      "C",
      "G B",
      undefined,
      "G I",
      "G E",
      "G S",
      "G R",
      "G W",
      "/",
      "G D",
      "G N",
      undefined,
      undefined,
      "G H",
    ]);
    expect(actions[0]?.label).toBe(t("newTicket"));
    expect(actions.every((action) => action.label.length > 0)).toBe(true);
  });

  it("closes the palette and routes each project action to its suffix", () => {
    const { actions, closePalette, goProject, go, openCreate } = setup();
    for (const [id, suffix] of [
      ["board", "board"],
      ["backlog", "backlog"],
      ["tickets", "tickets"],
      ["epics", "epics"],
      ["sprints", "sprints"],
      ["roadmap", "roadmap"],
    ] as const) {
      closePalette.mockClear();
      goProject.mockClear();
      actions.find((action) => action.id === id)?.run();
      expect(closePalette).toHaveBeenCalledTimes(1);
      expect(goProject).toHaveBeenCalledWith(suffix);
    }
    expect(go).not.toHaveBeenCalled();
    expect(openCreate).not.toHaveBeenCalled();
  });

  it("closes the palette and routes workspace actions to their URLs", () => {
    const { actions, closePalette, go, goProject, openCreate } = setup();
    for (const [id, path] of [
      ["wiki", "/w/acme/wiki"],
      ["search", "/w/acme/search"],
      ["dashboard", "/w/acme/dashboard"],
      ["notifications", "/w/acme/notifications"],
      ["reports", "/w/acme/reports"],
      ["projects", "/w/acme/projects"],
      ["home", "/w/acme"],
    ] as const) {
      go.mockClear();
      closePalette.mockClear();
      actions.find((action) => action.id === id)?.run();
      expect(closePalette).toHaveBeenCalledTimes(1);
      expect(go).toHaveBeenCalledWith(path);
    }
    actions.find((action) => action.id === "new-ticket")?.run();
    expect(openCreate).toHaveBeenCalledTimes(1);
    expect(goProject).not.toHaveBeenCalled();
  });
});
