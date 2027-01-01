// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SaveViewDialog } from "@/app/w/[ws]/p/[key]/backlog/backlog-view-dialogs";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

afterEach(() => cleanup());

describe("SaveViewDialog layout", () => {
  it("uses the shared DialogContent flex gap so sticky header/footer never overlap the view name input", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <SaveViewDialog open onOpenChange={vi.fn()} name="My view" onNameChange={vi.fn()} saving={false} onSave={vi.fn()} />
      </NextIntlClientProvider>,
    );
    const content = document.querySelector('[data-slot="dialog-content"]') as HTMLElement;
    const form = content.querySelector("form") as HTMLFormElement;
    expect(content.className).toContain("gap-4");
    expect(form.className).toContain("contents");
    expect(screen.getByLabelText("View name")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save view" })).toBeTruthy();
  });
});
