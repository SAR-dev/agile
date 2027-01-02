// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccessRequestClient } from "@/components/projects/access-request-client";
import { RoadmapComposer } from "@/components/projects/gantt/roadmap-composer";
import { CreatePageDialog } from "@/components/shell/create-page-dialog";
import { insertAudioBlock, isAudioFile } from "@/components/wiki/editor/audio-node";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  createPage: vi.fn(async (_input?: unknown) => ({ ok: true, data: { id: "p1", title: "Guide" } })),
  listSpaces: vi.fn(async (_input?: unknown) => ({ ok: true, data: [{ key: "DOCS", name: "Docs", access: "edit" }] })),
  requestAccess: vi.fn(async (_input?: unknown) => ({ ok: true, data: { id: "r1" } })),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/w/demo",
  useParams: () => ({ ws: "demo" }),
}));
vi.mock("@/app/actions/wiki-pages", () => ({ createPageAction: (input: unknown) => mocks.createPage(input) }));
vi.mock("@/app/actions/wiki-spaces", () => ({ listSpacesAction: (input: unknown) => mocks.listSpaces(input) }));
vi.mock("@/app/actions/projects", () => ({ requestProjectAccessAction: (input: unknown) => mocks.requestAccess(input) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

describe("small uncovered components", () => {
  it("creates a wiki page from the global Create menu dialog", async () => {
    render(wrap(<CreatePageDialog workspaceId="00000000-0000-4000-8000-000000000010" workspaceSlug="demo" open onOpenChange={vi.fn()} />));
    await waitFor(() => expect(screen.getByRole("combobox", { name: en.createMenu.space }).textContent).toContain("Docs"));
    fireEvent.change(screen.getByLabelText(en.createMenu.titleLabel), { target: { value: "Guide" } });
    fireEvent.click(screen.getByRole("button", { name: en.createMenu.submit }));
    await waitFor(() => expect(mocks.createPage).toHaveBeenCalledWith(expect.objectContaining({ spaceKey: "DOCS", title: "Guide" })));
  });

  it("submits a roadmap inline ticket composer", async () => {
    const onCreate = vi.fn(async () => true);
    render(wrap(<RoadmapComposer types={[{ key: "task", name: "Task" } as never]} onCreate={onCreate} onClose={vi.fn()} />));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "New bar" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith("New bar", "task"));
  });

  it("opens the access request dialog and sends a message", async () => {
    render(
      wrap(
        <AccessRequestClient
          workspaceId="00000000-0000-4000-8000-000000000010"
          projectKey="PRIV"
          projectName="Private"
          homeHref="/w/demo"
          pending={false}
        />,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: en.sharedUi.noAccess.requestAccess }));
    fireEvent.change(await screen.findByLabelText(en.projects.accessRequestMessageLabel), { target: { value: "Please add me" } });
    fireEvent.click(screen.getByRole("button", { name: en.projects.sendAccessRequest }));
    await waitFor(() =>
      expect(mocks.requestAccess).toHaveBeenCalledWith(expect.objectContaining({ key: "PRIV", message: "Please add me" })),
    );
  });

  it("recognises audio files and inserts audio blocks", () => {
    expect(isAudioFile(new File(["x"], "clip.mp3", { type: "audio/mpeg" }))).toBe(true);
    expect(isAudioFile(new File(["x"], "pic.png", { type: "image/png" }))).toBe(false);
    const run = vi.fn();
    const editor = { chain: () => ({ focus: () => ({ insertContent: (node: unknown) => ({ run }) }) }) };
    insertAudioBlock(editor as never, "att-1");
    expect(run).toHaveBeenCalledTimes(1);
  });
});
