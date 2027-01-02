// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { PageHeader } from "@/components/shell/page-header";
import { WatchButton } from "@/components/tickets/watch-button";
import { WikiPageMeta } from "@/components/wiki/wiki-page-meta";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

afterEach(() => cleanup());

const wrap = (ui: React.ReactNode, locale: "en" | "ja" = "en") => (
  <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : ja}>
    {ui}
  </NextIntlClientProvider>
);

const baseMeta = {
  hasContent: true,
  editor: "Ana Cruz",
  updatedAt: "2026-12-20T10:00:00.000Z",
  updated: "2h ago",
  updatedTitle: "Dec 20, 2026, 10:00 AM",
  version: 3,
  viewCount: 12,
  hasDraft: false,
};

describe("WikiPageMeta", () => {
  it("renders editor, time, views and version as separate items", () => {
    const { container } = render(wrap(<WikiPageMeta {...baseMeta} />));
    expect(screen.getByText("Ana Cruz").className).toContain("text-foreground");
    const time = container.querySelector("time");
    expect(time?.getAttribute("datetime")).toBe(baseMeta.updatedAt);
    expect(time?.getAttribute("title")).toBe(baseMeta.updatedTitle);
    expect(time?.textContent).toBe("2h ago");
    expect(screen.getByText("12 views")).toBeTruthy();
    expect(screen.getByText("v3")).toBeTruthy();
    expect(screen.queryByText("Draft")).toBeNull();
  });

  it("shows the Draft chip only when a draft exists", () => {
    render(wrap(<WikiPageMeta {...baseMeta} hasDraft />));
    expect(screen.getByText("Draft")).toBeTruthy();
  });

  it("shows only the no-content note and views for a page that was never published", () => {
    const { container } = render(wrap(<WikiPageMeta {...baseMeta} hasContent={false} version={0} />));
    expect(screen.getByText(en.wikiPage.noContentPublished)).toBeTruthy();
    expect(container.querySelector("time")).toBeNull();
    expect(screen.queryByText("v0")).toBeNull();
  });

  it("renders in Japanese", () => {
    render(wrap(<WikiPageMeta {...baseMeta} hasDraft />, "ja"));
    expect(screen.getByText("Ana Cruz")).toBeTruthy();
    expect(screen.getByText("下書き")).toBeTruthy();
  });
});

describe("PageHeader singleRow", () => {
  it("keeps title, meta and actions on one row from md up and puts meta on its own row below", () => {
    const { container } = render(
      <PageHeader singleRow title="Handbook" meta={<span>meta</span>} actions={<button type="button">act</button>} />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("border-b");
    const inner = root.firstElementChild as HTMLElement;
    expect(inner.className).toContain("md:flex-nowrap");
    expect(inner.className).toContain("max-w-page");
    const [title, meta, actions] = Array.from(inner.children) as HTMLElement[];
    expect(title.className).toContain("order-1");
    expect(actions.className).toContain("order-2");
    expect(meta.className).toContain("order-3");
    expect(meta.className).toContain("w-full");
    expect(meta.className).toContain("md:order-2");
  });

  it("leaves the default layout untouched", () => {
    const { container } = render(<PageHeader title="Tickets" meta="3 tickets" />);
    expect((container.firstElementChild as HTMLElement).className).not.toContain("md:flex-nowrap");
  });
});

describe("WatchButton compact", () => {
  it("keeps an accessible name and the pressed state with the label hidden visually", () => {
    render(wrap(<WatchButton target="page" compact watching count={4} />));
    const button = screen.getByRole("button", { name: /4/ });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.getAttribute("title")).toBe(button.querySelector(".sr-only")?.textContent);
  });
});
