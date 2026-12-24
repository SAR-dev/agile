// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import {
  ButtonVariants,
  CompositeVariants,
  FeedbackVariants,
  FieldVariants,
  StatusVariants,
  TicketCardVariants,
  VARIANT_INDEX,
  VariantIndex,
} from "@/app/showcase/variant-demos";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

afterEach(() => cleanup());

function renderPage(locale: "en" | "ja") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : ja}>
      <VariantIndex />
      <ButtonVariants />
      <FieldVariants />
      <StatusVariants />
      <FeedbackVariants />
      <CompositeVariants />
      <TicketCardVariants />
    </NextIntlClientProvider>,
  );
}

describe("showcase variant galleries", () => {
  it.each(["en", "ja"] as const)("every jump-index chip points at exactly one anchor (%s)", (locale) => {
    const { container } = renderPage(locale);
    const links = [...container.querySelectorAll<HTMLAnchorElement>("nav a")];
    expect(links.map((link) => link.textContent)).toEqual([...VARIANT_INDEX]);
    for (const link of links) {
      const id = link.getAttribute("href")?.slice(1) ?? "";
      expect(container.querySelectorAll(`[id="${id}"]`), id).toHaveLength(1);
    }
  });

  it("renders no interactive playground controls", () => {
    const { container } = renderPage("en");
    expect(container.querySelector("[data-playground-controls]")).toBeNull();
  });
});
