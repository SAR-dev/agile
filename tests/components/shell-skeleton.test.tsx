// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";
import en from "@/messages/en.json";

afterEach(() => cleanup());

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
});
