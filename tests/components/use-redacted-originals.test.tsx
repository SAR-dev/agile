// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRedactedOriginals } from "@/components/wiki/editor/use-redacted-originals";
import en from "@/messages/en.json";

const remove = vi.hoisted(() => vi.fn(async (_input: unknown) => ({ ok: true })));
vi.mock("@/app/actions/attachments", () => ({ deleteAttachmentAction: remove }));

const ID = "11111111-1111-4111-8111-111111111111";
const EMPTY = { type: "doc", content: [] };
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={{ editor: en.editor }}>
    {children}
  </NextIntlClientProvider>
);
const mount = () => renderHook(() => useRedactedOriginals("ticket:1"), { wrapper });

afterEach(() => {
  cleanup();
  remove.mockClear();
  window.localStorage.clear();
});

describe("useRedactedOriginals", () => {
  it("deletes only on flush, also after a remount", async () => {
    const first = mount();
    first.result.current.add(ID);
    expect(remove).not.toHaveBeenCalled();
    first.unmount();
    const { result } = mount();
    await result.current.flush(EMPTY);
    await result.current.flush(EMPTY);
    expect(remove).toHaveBeenCalledExactlyOnceWith({ attachmentId: ID });
  });

  it("keeps an original the saved content still shows", async () => {
    const { result } = mount();
    result.current.add(ID);
    await result.current.flush({ type: "doc", content: [{ type: "image", attrs: { src: `/api/attachments/${ID}/download` } }] });
    expect(remove).not.toHaveBeenCalled();
  });

  it("forgets everything when the edit is cancelled", async () => {
    const { result } = mount();
    result.current.add(ID);
    result.current.clear();
    await result.current.flush(EMPTY);
    expect(remove).not.toHaveBeenCalled();
  });
});
