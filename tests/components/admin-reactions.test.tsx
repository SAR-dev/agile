// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

const { setEmojis, push } = vi.hoisted(() => ({ setEmojis: vi.fn(), push: vi.fn() }));

// A native select stands in for the Radix one, which jsdom cannot drive.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: React.ReactNode }) => (
    <select value={value} onChange={(event) => onValueChange(event.target.value)}>
      {children}
    </select>
  ),
  SelectContent: ({ children }: { children: React.ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
  SelectTrigger: () => null,
  SelectValue: () => null,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push }) }));
vi.mock("@/app/actions/admin", () => ({ adminSetReactionEmojisAction: setEmojis }));

import { AdminReactionsClient } from "@/app/admin/settings/reactions/reactions-client";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const wrap = (ui: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={{ admin: en.admin, errors: en.errors }}>
    {ui}
  </NextIntlClientProvider>
);

const workspaces = [
  { slug: "acme", name: "Acme" },
  { slug: "other", name: "Other" },
];

function renderEditor(projects = [{ key: "ENG", name: "Engineering", archived: false, emojis: ["👍"] }]) {
  render(wrap(<AdminReactionsClient workspaces={workspaces} selectedSlug="acme" workspaceId="ws-1" projects={projects} />));
  return screen.getByRole("heading", { level: 2, name: /ENG/ }).closest("section") as HTMLElement;
}

describe("admin reaction emoji editor", () => {
  it("toggles the palette and saves the selection for that project", async () => {
    setEmojis.mockResolvedValue({ ok: true, data: ["👍", "🔥"] });
    const section = renderEditor();

    // Clean state: nothing to save until the selection changes.
    const save = screen.getByRole("button", { name: "Save reaction emojis" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(screen.getByRole("button", { name: "React with 👍" }).getAttribute("aria-pressed")).toBe("true");
    expect(section.getAttribute("aria-labelledby")).toBe("reaction-emojis-ws-1-ENG");

    fireEvent.click(screen.getByRole("button", { name: "React with 🔥" }));
    expect(save.disabled).toBe(false);

    fireEvent.click(save);
    await waitFor(() => expect(setEmojis).toHaveBeenCalledWith({ workspaceId: "ws-1", key: "ENG", emojis: ["👍", "🔥"] }));
    // The save lands and the editor returns to its clean state.
    await waitFor(() => expect((screen.getByRole("button", { name: "Save reaction emojis" }) as HTMLButtonElement).disabled).toBe(true));
  });

  it("keeps at least one emoji and caps the selection at twelve", () => {
    renderEditor();
    const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

    // The only selected emoji cannot be removed.
    fireEvent.click(button("React with 👍"));
    expect(button("React with 👍").getAttribute("aria-pressed")).toBe("true");

    // Fill up to the cap: twelve selected, everything else locks out.
    for (const name of [
      "React with 🎉",
      "React with ❤️",
      "React with 👀",
      "React with 🚀",
      "React with 🔥",
      "React with 👏",
      "React with 🙏",
      "React with 😂",
      "React with 😮",
      "React with 😢",
      "React with 😡",
    ]) {
      fireEvent.click(button(name));
    }
    expect(screen.getByText("12 selected — choose 1 to 12.")).toBeTruthy();
    expect(button("React with 🤔").disabled).toBe(true);

    // Below the cap the next emoji unlocks again.
    fireEvent.click(button("React with 🔥"));
    expect(button("React with 🤔").disabled).toBe(false);
  });

  it("switches workspaces through the query, not client state", () => {
    renderEditor();
    const select = document.querySelector("select") as HTMLSelectElement;
    expect(select.value).toBe("acme");

    fireEvent.change(select, { target: { value: "other" } });
    expect(push).toHaveBeenCalledWith("/admin/settings/reactions?ws=other");
  });

  it("explains an empty instance and an empty workspace", () => {
    const { rerender } = render(wrap(<AdminReactionsClient workspaces={[]} selectedSlug={null} workspaceId={null} projects={[]} />));
    expect(screen.getByText("No workspaces yet — create one first.")).toBeTruthy();

    rerender(
      wrap(<AdminReactionsClient workspaces={[{ slug: "acme", name: "Acme" }]} selectedSlug="acme" workspaceId="ws-1" projects={[]} />),
    );
    expect(screen.getByText("This workspace has no projects yet.")).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });
});
