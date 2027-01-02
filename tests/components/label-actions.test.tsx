// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LabelActions } from "@/components/wiki/label-actions";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ rename: vi.fn(), remove: vi.fn(), refresh: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/app/actions/wiki-pages", () => ({
  renamePageLabelAction: (input: unknown) => mocks.rename(input),
  deletePageLabelAction: (input: unknown) => mocks.remove(input),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

afterEach(() => cleanup());
beforeEach(() => {
  vi.clearAllMocks();
  mocks.rename.mockResolvedValue({ ok: true, data: {} });
  mocks.remove.mockResolvedValue({ ok: true, data: {} });
});

const ui = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ wikiPage: en.wikiPage, errors: en.errors, common: en.common }}>
      <LabelActions workspaceId="w1" spaceKey="DOCS" label="Old label" />
    </NextIntlClientProvider>,
  );

const openMenu = async () => {
  fireEvent.pointerDown(screen.getByRole("button", { name: en.wikiPage.labelActions.replace("{label}", "Old label") }), {
    button: 0,
    ctrlKey: false,
  });
};

describe("LabelActions", () => {
  it("renames a label through the dialog and refreshes", async () => {
    ui();
    await openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(en.wikiPage.renameLabel) }));
    const input = await screen.findByLabelText(en.wikiPage.newLabel);
    fireEvent.change(input, { target: { value: "  New name  " } });
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.save }));
    await waitFor(() => expect(mocks.rename).toHaveBeenCalledTimes(1));
    expect(mocks.rename).toHaveBeenCalledWith({ workspaceId: "w1", spaceKey: "DOCS", from: "Old label", to: "new name" });
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.wikiPage.labelRenamed.replace("{from}", "Old label").replace("{to}", "new name"));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("shows invalid-label error without calling the server", async () => {
    ui();
    await openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(en.wikiPage.renameLabel) }));
    const input = await screen.findByLabelText(en.wikiPage.newLabel);
    fireEvent.change(input, { target: { value: "bad\u0007label" } });
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.save }));
    expect(await screen.findByText(en.wikiPage.labelInvalid)).toBeTruthy();
    expect(mocks.rename).not.toHaveBeenCalled();
  });

  it("shows the server error when a rename fails", async () => {
    mocks.rename.mockResolvedValueOnce({ ok: false, error: { message: "Label already exists" } });
    ui();
    await openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(en.wikiPage.renameLabel) }));
    const input = await screen.findByLabelText(en.wikiPage.newLabel);
    fireEvent.change(input, { target: { value: "Taken" } });
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.save }));
    expect(await screen.findByText("Label already exists")).toBeTruthy();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("deletes a label after confirmation", async () => {
    ui();
    await openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(en.wikiPage.deleteLabel) }));
    const confirm = await screen.findByRole("button", { name: en.wikiPage.delete });
    fireEvent.click(confirm);
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1));
    expect(mocks.remove).toHaveBeenCalledWith({ workspaceId: "w1", spaceKey: "DOCS", label: "Old label" });
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.wikiPage.labelDeleted.replace("{label}", "Old label"));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("toasts the server error when a delete fails", async () => {
    mocks.remove.mockResolvedValueOnce({ ok: false, error: { message: "Busy" } });
    ui();
    await openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(en.wikiPage.deleteLabel) }));
    const confirm = await screen.findByRole("button", { name: en.wikiPage.delete });
    fireEvent.click(confirm);
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Busy"));
  });
});
