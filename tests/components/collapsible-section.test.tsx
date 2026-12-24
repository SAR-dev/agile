// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CollapsibleSection, CollapsibleSectionGroup } from "@/components/disclosure/collapsible-section";

afterEach(() => cleanup());

describe("CollapsibleSection", () => {
  it("is folded when empty, with its body kept mounted", () => {
    render(
      <CollapsibleSection title="Labels">
        <input aria-label="label" defaultValue="half typed" />
      </CollapsibleSection>,
    );
    const header = screen.getByRole("button", { name: /Labels/ });
    expect(header.getAttribute("aria-expanded")).toBe("false");
    // Mounted (state survives) but hidden.
    const field = screen.getByLabelText("label") as HTMLInputElement;
    expect(field.value).toBe("half typed");
    expect(field.closest("[hidden]")).toBeTruthy();
  });

  it("is open when it has values and opens when values appear later", () => {
    const { rerender } = render(
      <CollapsibleSection title="Attachments" hasValues>
        <p>file one</p>
      </CollapsibleSection>,
    );
    expect(screen.getByRole("button", { name: /Attachments/ }).getAttribute("aria-expanded")).toBe("true");

    rerender(
      <CollapsibleSection title="Attachments" hasValues={false}>
        <p>file one</p>
      </CollapsibleSection>,
    );
    const header = screen.getByRole("button", { name: /Attachments/ });
    // It does not close itself when the values go away.
    expect(header.getAttribute("aria-expanded")).toBe("true");

    // A first value opens a folded section.
    cleanup();
    const second = render(
      <CollapsibleSection title="Time tracking">
        <p>no entries</p>
      </CollapsibleSection>,
    );
    expect(screen.getByRole("button", { name: /Time tracking/ }).getAttribute("aria-expanded")).toBe("false");
    second.rerender(
      <CollapsibleSection title="Time tracking" hasValues>
        <p>2h logged</p>
      </CollapsibleSection>,
    );
    expect(screen.getByRole("button", { name: /Time tracking/ }).getAttribute("aria-expanded")).toBe("true");
  });

  it("opens a folded section that already has values when openWhen turns true, and never closes it", () => {
    const { rerender } = render(
      <CollapsibleSection title="Attachments" hasValues defaultOpen={false} openWhen={false}>
        <p>files</p>
      </CollapsibleSection>,
    );
    const header = screen.getByRole("button", { name: /Attachments/ });
    fireEvent.click(header); // open at start (it has values): fold it by hand
    expect(header.getAttribute("aria-expanded")).toBe("false");
    rerender(
      <CollapsibleSection title="Attachments" hasValues openWhen>
        <p>files</p>
      </CollapsibleSection>,
    );
    expect(header.getAttribute("aria-expanded")).toBe("true");
    rerender(
      <CollapsibleSection title="Attachments" hasValues openWhen={false}>
        <p>files</p>
      </CollapsibleSection>,
    );
    expect(header.getAttribute("aria-expanded")).toBe("true");
  });

  it("reports automatic opens through onOpenChange", () => {
    const seen: boolean[] = [];
    const { rerender } = render(
      <CollapsibleSection title="Checklist" onOpenChange={(open) => seen.push(open)}>
        <p>items</p>
      </CollapsibleSection>,
    );
    rerender(
      <CollapsibleSection title="Checklist" hasValues onOpenChange={(open) => seen.push(open)}>
        <p>items</p>
      </CollapsibleSection>,
    );
    expect(seen).toEqual([true]);
  });

  it("hands the open state to a function body, which stays mounted while folded", () => {
    render(
      <CollapsibleSection title="Related tickets">{(open) => <input aria-label="search" data-open={String(open)} />}</CollapsibleSection>,
    );
    const header = screen.getByRole("button", { name: /Related tickets/ });
    // Mounted while folded, but told it is not open yet.
    expect(screen.getByLabelText("search").getAttribute("data-open")).toBe("false");
    fireEvent.click(header);
    expect(screen.getByLabelText("search").getAttribute("data-open")).toBe("true");
    fireEvent.click(header);
    expect(screen.getByLabelText("search").getAttribute("data-open")).toBe("false");
  });

  it("starts a function body open when the section has values", () => {
    render(
      <CollapsibleSection title="Related tickets" hasValues>
        {(open) => <p>{open ? "open" : "folded"}</p>}
      </CollapsibleSection>,
    );
    expect(screen.getByText("open")).toBeTruthy();
  });

  it("hides the group's rules when every section in it is hidden", () => {
    const { container } = render(
      <CollapsibleSectionGroup>
        <CollapsibleSection title="One" canEdit={false}>
          <p>1</p>
        </CollapsibleSection>
      </CollapsibleSectionGroup>,
    );
    const group = container.firstElementChild as HTMLElement;
    expect(group.children).toHaveLength(0);
    expect(group.className).toContain("empty:hidden");
  });

  it("folds by hand without losing typed text", () => {
    render(
      <CollapsibleSection title="Checklist" hasValues>
        <input aria-label="item" />
      </CollapsibleSection>,
    );
    const header = screen.getByRole("button", { name: /Checklist/ });
    const field = screen.getByLabelText("item") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "typed" } });
    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect((screen.getByLabelText("item") as HTMLInputElement).value).toBe("typed");
    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("true");
  });

  it("hides an empty section the viewer cannot add to, and shows one with values read-only", () => {
    const { container } = render(
      <CollapsibleSection title="Labels" canEdit={false}>
        <p>none</p>
      </CollapsibleSection>,
    );
    expect(container.innerHTML).toBe("");
    cleanup();
    render(
      <CollapsibleSection title="Labels" canEdit={false} hasValues>
        <p>bug</p>
      </CollapsibleSection>,
    );
    expect(screen.getByRole("button", { name: /Labels/ })).toBeTruthy();
    expect(screen.getByText("bug")).toBeTruthy();
  });

  it("shows the count, the folded summary and the meta slot", () => {
    render(
      <CollapsibleSection title="Linked tickets" count={2} summary="blocks ENG-1" meta="1 blocking">
        <p>list</p>
      </CollapsibleSection>,
    );
    const header = screen.getByRole("button", { name: /Linked tickets/ });
    expect(header.textContent).toContain("2");
    expect(header.textContent).toContain("blocks ENG-1");
    expect(header.textContent).toContain("1 blocking");
  });

  it("groups sections into one divided list", () => {
    const { container } = render(
      <CollapsibleSectionGroup>
        <CollapsibleSection title="One">
          <p>1</p>
        </CollapsibleSection>
        <CollapsibleSection title="Two">
          <p>2</p>
        </CollapsibleSection>
      </CollapsibleSectionGroup>,
    );
    const group = container.firstElementChild as HTMLElement;
    expect(group.className).toContain("divide-y");
    expect(group.children).toHaveLength(2);
  });
});
