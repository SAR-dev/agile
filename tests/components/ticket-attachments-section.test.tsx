// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TicketAttachmentsSection } from "@/components/tickets/ticket-attachments-section";
import type { AttachmentView } from "@/lib/attachments/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ remove: vi.fn(), refresh: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }));

vi.mock("@/app/actions/attachments", () => ({ deleteAttachmentAction: (input: unknown) => mocks.remove(input) }));
vi.mock("@/components/tickets/ticket-refresh", () => ({ useTicketRefresh: () => mocks.refresh }));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

const view = (overrides: Partial<AttachmentView> = {}): AttachmentView => ({
  id: "a1",
  name: "shot.png",
  sizeBytes: 1234,
  mimeType: "image/png",
  kind: "image",
  downloadUrl: "/api/attachments/a1/download",
  uploadedBy: { id: "u1", name: "Ana" },
  createdAt: "2026-01-02T03:04:05Z",
  ...overrides,
});

const queue = () => ({ items: [], add: vi.fn(), cancel: vi.fn(), retry: vi.fn(), remove: vi.fn() }) as never;

const ui = (props: Partial<React.ComponentProps<typeof TicketAttachmentsSection>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, common: en.common, uploads: en.uploads }}>
      <TicketAttachmentsSection attachments={[view()]} uploads={queue()} viewerId="u1" canModerate={false} {...props} />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.remove.mockResolvedValue({ ok: true, data: {} });
});

afterEach(() => cleanup());

describe("TicketAttachmentsSection", () => {
  it("lists the image and offers delete for the uploader", async () => {
    ui();
    const del = await screen.findByRole("button", {
      name: en.tickets.deleteNamed.replace("{name}", "shot.png"),
    });
    fireEvent.click(del);
    // The confirmation dialog appears with the file name.
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.tickets.delete }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ attachmentId: "a1" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.attachmentDeleted);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("hides delete from someone who neither uploaded nor moderates", async () => {
    ui({ viewerId: "u2" });
    expect(await screen.findByText("shot.png")).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.tickets.deleteNamed.replace("{name}", "shot.png") })).toBeNull();
  });

  it("shows delete to a moderator even for another person's file", async () => {
    ui({ viewerId: "u2", canModerate: true });
    expect(await screen.findByRole("button", { name: en.tickets.deleteNamed.replace("{name}", "shot.png") })).toBeTruthy();
  });

  it("toasts the server message when a delete fails", async () => {
    mocks.remove.mockResolvedValueOnce({ ok: false, error: { message: "Locked" } });
    ui();
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.deleteNamed.replace("{name}", "shot.png") }));
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.delete }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Locked"));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("renders file rows with a download action for non-images", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    ui({
      attachments: [view({ id: "a2", name: "notes.txt", kind: "file", mimeType: "text/plain" })],
    });
    const download = await screen.findByRole("button", { name: en.tickets.downloadNamed.replace("{name}", "notes.txt") });
    fireEvent.click(download);
    expect(open).toHaveBeenCalledWith("/api/attachments/a1/download", "_blank", "noopener");
    open.mockRestore();
  });

  it("hides the dropzone when editing is off", async () => {
    ui({ canEdit: false });
    expect(await screen.findByText("shot.png")).toBeTruthy();
    expect(document.querySelector("[data-add-form]")).toBeNull();
  });

  it("renders an empty section without crashing", () => {
    ui({ attachments: [] });
    expect(document.querySelector("[data-slot='summary-list']")?.textContent ?? "").toBe("");
  });
});
