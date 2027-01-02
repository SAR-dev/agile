// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PageBody, PageHeader } from "@/components/shell/page-header";

afterEach(() => cleanup());

describe("shared page frame", () => {
  it("caps the inner header and body at --page-max-width while the divider spans the content area", () => {
    const { container } = render(
      <>
        <PageHeader title="General" actions={<button type="button">Save</button>} />
        <PageBody>Content</PageBody>
      </>,
    );
    const header = container.querySelector('[data-slot="page-header"]') as HTMLElement;
    const body = screen.getByText("Content");
    expect(header.className).toContain("border-b");
    expect(header.className).toContain("h-14");
    expect(header.className).toContain("items-center");
    expect(header.firstElementChild?.className).toContain("max-w-page");
    expect(body.className).toContain("max-w-page");
    expect(body.className).toContain("p-5");
  });

  it("uses the full content width when wide", () => {
    const { container } = render(
      <>
        <PageHeader wide title="Board" />
        <PageBody wide>Board content</PageBody>
      </>,
    );
    const header = container.querySelector('[data-slot="page-header"]') as HTMLElement;
    expect(header.firstElementChild?.className).not.toContain("max-w-page");
    expect(screen.getByText("Board content").className).not.toContain("max-w-page");
  });
});
