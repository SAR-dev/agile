// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AreaLoading } from "@/components/shell/area-loading";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";
import en from "@/messages/en.json";

const nav = vi.hoisted(() => ({ pathname: null as string | null }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  nav.pathname = null;
});

const show = (pathname: string, node: React.ReactNode = <ShellSkeleton />) => {
  nav.pathname = pathname;
  return render(
    <NextIntlClientProvider locale="en" messages={{ common: en.common }}>
      {node}
    </NextIntlClientProvider>,
  ).container;
};
const part = (container: HTMLElement, name: string) => container.querySelector<HTMLElement>(`[data-slot="shell-skeleton-${name}"]`);

describe("ShellSkeleton", () => {
  it("shows the rail, sidebar and top bar placeholders while the shell layout resolves", () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={{ common: en.common }}>
        <ShellSkeleton />
      </NextIntlClientProvider>,
    );
    expect(container.querySelector('[data-slot="shell-skeleton-rail"]')).toBeTruthy();
    expect(container.querySelector('[data-slot="shell-skeleton-sidebar"]')).toBeTruthy();
    expect(container.querySelector('[data-slot="shell-skeleton-topbar"]')).toBeTruthy();
  });

  it("is announced as busy with a screen-reader loading label", () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={{ common: en.common }}>
        <ShellSkeleton />
      </NextIntlClientProvider>,
    );
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(screen.getByText(en.common.loading)).toBeTruthy();
  });

  it.each([
    ["/w/demo", true, true],
    ["/w/demo/p/DEMO/board", true, true],
    ["/account/profile", true, true],
    ["/notes", true, false],
    ["/w/demo/meetings", true, false],
    ["/admin/users", false, true],
    ["/feedback", false, true],
  ])("draws the columns the real shell has at %s", (pathname, rail, sidebar) => {
    const container = show(pathname);
    expect(Boolean(part(container, "rail"))).toBe(rail);
    expect(Boolean(part(container, "sidebar"))).toBe(sidebar);
    expect(part(container, "topbar")).toBeTruthy();
  });

  it("uses the rail and sidebar widths this browser remembers", () => {
    window.localStorage.setItem("layout:rail-expanded", "1");
    window.localStorage.setItem("layout:sidebar-width", "320");
    const container = show("/w/demo");
    expect(part(container, "rail")?.dataset.rail).toBe("full");
    expect(part(container, "sidebar")?.style.getPropertyValue("--sidebar-width")).toBe("320px");
  });
});

describe("AreaLoading", () => {
  const loader = (
    <AreaLoading>
      <p>public loader</p>
    </AreaLoading>
  );

  it.each(["/w/demo", "/account/profile", "/admin", "/notes", "/feedback"])("keeps the shell on the way to %s", (pathname) => {
    const container = show(pathname, loader);
    expect(part(container, "topbar")).toBeTruthy();
    expect(screen.queryByText("public loader")).toBeNull();
  });

  it.each(["/", "/w", "/login", "/docs", "/w/demo/wiki/ENG/abc/print"])("shows the public loader for %s", (pathname) => {
    const container = show(pathname, loader);
    expect(screen.getByText("public loader")).toBeTruthy();
    expect(part(container, "topbar")).toBeNull();
  });
});
