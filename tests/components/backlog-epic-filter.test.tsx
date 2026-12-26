// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BacklogToolbar } from "@/app/w/[ws]/p/[key]/backlog/backlog-toolbar";
import en from "@/messages/en.json";

vi.mock("@/components/tickets/saved-view-menu", () => ({ SavedViewMenu: () => null }));

afterEach(cleanup);

describe("backlog toolbar epic filter", () => {
  it("shows the chosen epic as a chip that can be removed", () => {
    const onFiltersChange = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <BacklogToolbar
          filters={{ q: "", assigneeId: "", label: "", type: "", epic: "Checkout", mine: false, blocked: false }}
          people={[]}
          labelOptions={[]}
          epicOptions={[{ value: "Checkout", label: "ENG-1 Checkout" }]}
          savedViews={[]}
          activeViewId={undefined}
          deletingViewId={null}
          onFiltersChange={onFiltersChange}
          onSelectView={vi.fn()}
          onSaveCurrent={vi.fn()}
          onDeleteView={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Epic: ENG-1 Checkout")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Epic: ENG-1 Checkout/ }));
    expect(onFiltersChange).toHaveBeenCalledWith({ epic: "" });
  });
});
