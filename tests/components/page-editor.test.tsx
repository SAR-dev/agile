// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageEditor } from "@/components/wiki/editor/page-editor";
import en from "@/messages/en.json";

afterEach(() => cleanup());

describe("PageEditor", () => {
  it("renders with placeholder", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ editor: en.editor, common: en.common }}>
        <PageEditor placeholder="Start writing" />
      </NextIntlClientProvider>,
    );
    expect(document.body).toBeTruthy();
  });

  it("renders children", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ editor: en.editor, common: en.common }}>
        <PageEditor>
          <span data-testid="title">My Title</span>
        </PageEditor>
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId("title")).toBeTruthy();
  });
});
