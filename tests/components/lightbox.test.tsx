// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Lightbox, type LightboxItem, toLightboxItem } from "@/components/tickets/lightbox";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const longJapaneseName = "博物館の改装工事に関する設計図と施工計画書_第3版_最終確認用.png";

const sampleItems: LightboxItem[] = [
  {
    id: "a-1",
    name: "dashboard.png",
    kind: "image",
    previewUrl: "/api/attachments/a-1/download",
    thumbUrl: "/api/attachments/a-1/thumb",
    downloadUrl: "/api/attachments/a-1/download",
    size: 2048,
    uploadedByName: "Ada Lovelace",
    uploadedAt: "2026-12-25",
  },
  {
    id: "a-2",
    name: "仕様書.pdf",
    kind: "file",
    downloadUrl: "/api/attachments/a-2/download",
    size: 512 * 1024,
    uploadedByName: "Mo Tanaka",
    uploadedAt: "2026-12-24",
  },
  {
    id: "a-3",
    name: "optimized-clip.png",
    kind: "image",
    previewUrl: "/api/attachments/a-3/download",
    downloadUrl: "/api/attachments/a-3/download",
    processed: true,
    size: 1024 * 1024,
  },
];

type RenderOptions = Partial<React.ComponentProps<typeof Lightbox>> & { locale?: "en" | "ja" };

function renderLightbox(options: RenderOptions = {}) {
  const { locale = "en", open = true, ...props } = options;
  const messages = locale === "ja" ? ja : en;
  const onOpenChange = props.onOpenChange ?? vi.fn();
  const onIndexChange = props.onIndexChange ?? vi.fn();
  render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <Lightbox
        items={props.items ?? sampleItems}
        open={open}
        onOpenChange={onOpenChange}
        index={props.index}
        onIndexChange={onIndexChange}
        trigger={props.trigger}
        onDownload={props.onDownload}
        className={props.className}
      />
    </NextIntlClientProvider>,
  );
  return { onOpenChange, onIndexChange, messages };
}

function renderUncontrolled(trigger: React.ReactNode) {
  const onOpenChange = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <Lightbox items={sampleItems} onOpenChange={onOpenChange} trigger={trigger} />
    </NextIntlClientProvider>,
  );
  return { onOpenChange };
}

type Messages = typeof en | typeof ja;

const dialog = () => screen.getByRole("dialog");
const closeButtons = (messages: Messages = en) => within(dialog()).getAllByRole("button", { name: messages.tickets.close });
const zoomButton = (name: string) => within(dialog()).getByRole("button", { name }) as HTMLButtonElement;
const zoomPercent = (messages: Messages = en) => within(dialog()).getByRole("button", { name: messages.tickets.fitToScreen }).textContent;

beforeAll(() => {
  // Pointer panning calls setPointerCapture, which jsdom does not implement.
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
});

afterEach(() => cleanup());

describe("Lightbox", () => {
  it("shows the name, image preview, counter, size, uploader, date and forced download link", () => {
    renderLightbox();

    const view = within(dialog());
    expect(view.getByRole("heading", { name: "dashboard.png" })).toBeTruthy();
    const description = view.getByText(/1 of 3/);
    expect(description.textContent).toContain("1 of 3");
    expect(description.textContent).toContain("2 KB");
    expect(description.textContent).toContain("Ada Lovelace");
    expect(description.textContent).toContain("2026-12-25");

    expect(view.getByRole("img", { name: "dashboard.png" })).toBeTruthy();
    expect(document.querySelector('img[aria-hidden="true"]')?.getAttribute("src")).toBe("/api/attachments/a-1/thumb");

    const download = view.getByRole("link", { name: en.tickets.downloadOriginal });
    expect(download.getAttribute("href")).toBe("/api/attachments/a-1/download");
    expect(download.getAttribute("download")).toBe("dashboard.png");
    expect(zoomPercent()).toBe("100%");
  });

  it("opens from a trigger and closes via the footer Close button, the X button and Escape", async () => {
    const { onOpenChange } = renderUncontrolled(<button type="button">Open preview</button>);
    expect(screen.queryByRole("dialog")).toBeNull();

    const trigger = screen.getByRole("button", { name: "Open preview" });
    fireEvent.click(trigger);
    expect(dialog()).toBeTruthy();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    // There are two Close controls: the lightbox footer button and the dialog's X.
    const buttons = closeButtons();
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0] as HTMLButtonElement);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    fireEvent.click(trigger);
    fireEvent.click(closeButtons()[1] as HTMLButtonElement);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("reports Escape and Close to the parent when open is controlled", () => {
    const { onOpenChange } = renderLightbox();
    fireEvent.keyDown(dialog(), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(dialog()).toBeTruthy();

    fireEvent.click(closeButtons()[1] as HTMLButtonElement);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("navigates with Previous/Next buttons, disables them at the ends and resets zoom", () => {
    const { onIndexChange } = renderLightbox();
    const view = within(dialog());
    const previous = view.getByRole("button", { name: en.tickets.previousAttachment }) as HTMLButtonElement;
    const next = view.getByRole("button", { name: en.tickets.nextAttachment }) as HTMLButtonElement;
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(false);

    fireEvent.click(view.getByRole("button", { name: en.tickets.zoomIn }));
    expect(zoomPercent()).toBe("125%");

    fireEvent.click(next);
    expect(view.getByRole("heading", { name: "仕様書.pdf" })).toBeTruthy();
    expect(view.getByText(/2 of 3/).textContent).toContain("512 KB");
    expect(view.getByText(/2 of 3/).textContent).toContain("Mo Tanaka");
    expect(view.getByText(/2 of 3/).textContent).toContain("2026-12-24");
    expect(zoomPercent()).toBe("100%");
    expect(view.getByRole("link", { name: en.tickets.download }).getAttribute("href")).toBe("/api/attachments/a-2/download");
    expect(onIndexChange).toHaveBeenLastCalledWith(1);

    fireEvent.click(next);
    expect(view.getByRole("heading", { name: "optimized-clip.png" })).toBeTruthy();
    expect(view.getByText(/3 of 3/).textContent).toContain("1.0 MB");
    // A server-processed image is downloaded, not labelled "Download original".
    expect(view.getByRole("link", { name: en.tickets.download })).toBeTruthy();
    expect(next.disabled).toBe(true);
    expect(previous.disabled).toBe(false);
    expect(onIndexChange).toHaveBeenLastCalledWith(2);

    fireEvent.click(previous);
    expect(view.getByRole("heading", { name: "仕様書.pdf" })).toBeTruthy();
    expect(onIndexChange).toHaveBeenLastCalledWith(1);
  });

  it("navigates with ArrowLeft and ArrowRight and stops at both ends", () => {
    renderLightbox();
    const view = within(dialog());

    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    expect(view.getByRole("heading", { name: "仕様書.pdf" })).toBeTruthy();
    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    expect(view.getByRole("heading", { name: "optimized-clip.png" })).toBeTruthy();
    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    expect(view.getByRole("heading", { name: "optimized-clip.png" })).toBeTruthy();

    fireEvent.keyDown(dialog(), { key: "ArrowLeft" });
    expect(view.getByRole("heading", { name: "仕様書.pdf" })).toBeTruthy();
    fireEvent.keyDown(dialog(), { key: "ArrowLeft" });
    expect(view.getByRole("heading", { name: "dashboard.png" })).toBeTruthy();
    fireEvent.keyDown(dialog(), { key: "ArrowLeft" });
    expect(view.getByRole("heading", { name: "dashboard.png" })).toBeTruthy();
  });

  it("zooms with buttons and keyboard shortcuts, clamps to 25%–500% and fits to screen", () => {
    renderLightbox();
    const zoomIn = zoomButton(en.tickets.zoomIn);
    const zoomOut = zoomButton(en.tickets.zoomOut);
    const fit = zoomButton(en.tickets.fitToScreen);

    fireEvent.click(zoomIn);
    expect(zoomPercent()).toBe("125%");
    fireEvent.click(zoomOut);
    expect(zoomPercent()).toBe("100%");

    for (let index = 0; index < 5; index += 1) fireEvent.click(zoomOut);
    expect(zoomPercent()).toBe("25%");
    expect(zoomOut.disabled).toBe(true);
    expect(zoomIn.disabled).toBe(false);

    for (let index = 0; index < 25; index += 1) fireEvent.click(zoomIn);
    expect(zoomPercent()).toBe("500%");
    expect(zoomIn.disabled).toBe(true);
    expect(zoomOut.disabled).toBe(false);

    fireEvent.click(fit);
    expect(zoomPercent()).toBe("100%");

    fireEvent.keyDown(dialog(), { key: "+" });
    expect(zoomPercent()).toBe("125%");
    fireEvent.keyDown(dialog(), { key: "=" });
    expect(zoomPercent()).toBe("150%");
    fireEvent.keyDown(dialog(), { key: "-" });
    expect(zoomPercent()).toBe("125%");
    fireEvent.keyDown(dialog(), { key: "_" });
    expect(zoomPercent()).toBe("100%");
    fireEvent.keyDown(dialog(), { key: "+" });
    fireEvent.keyDown(dialog(), { key: "0" });
    expect(zoomPercent()).toBe("100%");
  });

  it("disables zoom controls for non-image attachments", () => {
    renderLightbox({ index: 1 });
    expect(zoomButton(en.tickets.zoomIn).disabled).toBe(true);
    expect(zoomButton(en.tickets.zoomOut).disabled).toBe(true);
    expect(zoomButton(en.tickets.fitToScreen).disabled).toBe(true);
    expect(zoomPercent()).toBe("100%");
  });

  it("toggles zoom by clicking the image, but treats a drag as a pan instead", () => {
    renderLightbox();
    const image = within(dialog()).getByRole("img", { name: "dashboard.png" });
    const stage = image.parentElement?.parentElement as HTMLElement;
    expect(stage).toBeTruthy();

    fireEvent.click(image);
    expect(zoomPercent()).toBe("200%");

    // Drag the zoomed stage: the following click must not reset zoom.
    fireEvent.pointerDown(stage, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(stage, { clientX: 80, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(stage, { clientX: 80, clientY: 10, pointerId: 1 });
    fireEvent.click(image);
    expect(zoomPercent()).toBe("200%");

    // A plain click without dragging returns to fit.
    fireEvent.pointerDown(stage, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(stage, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.click(image);
    expect(zoomPercent()).toBe("100%");
  });

  it("calls onDownload instead of rendering a download link", () => {
    const onDownload = vi.fn();
    renderLightbox({ onDownload });
    const view = within(dialog());
    expect(view.queryByRole("link", { name: en.tickets.downloadOriginal })).toBeNull();
    fireEvent.click(view.getByRole("button", { name: en.tickets.downloadOriginal }));
    expect(onDownload).toHaveBeenCalledWith(sampleItems[0]);
  });

  it("disables the download action when an item has no download URL", () => {
    renderLightbox({ items: [{ ...(sampleItems[0] as LightboxItem), downloadUrl: undefined }] });
    const button = within(dialog()).getByRole("button", { name: en.tickets.downloadOriginal }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(within(dialog()).queryByRole("link")).toBeNull();
  });

  it("shows a preview-unavailable fallback when the image fails to load or has no preview URL", () => {
    renderLightbox();
    fireEvent.error(within(dialog()).getByRole("img", { name: "dashboard.png" }));
    expect(within(dialog()).getByText(en.tickets.previewUnavailable)).toBeTruthy();
    expect(within(dialog()).queryByRole("img", { name: "dashboard.png" })).toBeNull();

    cleanup();
    renderLightbox({ items: [{ ...(sampleItems[0] as LightboxItem), previewUrl: undefined }] });
    expect(within(dialog()).getByText(en.tickets.previewUnavailable)).toBeTruthy();
  });

  it("shows 'No attachments' and disables actions for an empty list", () => {
    renderLightbox({ items: [] });
    const view = within(dialog());
    expect(view.getByRole("heading", { name: en.tickets.preview })).toBeTruthy();
    expect(view.getByText(en.tickets.noAttachments)).toBeTruthy();
    expect(view.queryByRole("button", { name: en.tickets.previousAttachment })).toBeNull();
    expect(view.queryByRole("button", { name: en.tickets.nextAttachment })).toBeNull();
    expect(zoomButton(en.tickets.zoomIn).disabled).toBe(true);
    expect(zoomButton(en.tickets.zoomOut).disabled).toBe(true);
    expect(zoomButton(en.tickets.fitToScreen).disabled).toBe(true);
    expect((view.getByRole("button", { name: en.tickets.download }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    expect(view.getByText(en.tickets.noAttachments)).toBeTruthy();
  });

  it("localizes the counter, controls and a long Japanese filename in Japanese", () => {
    const items: LightboxItem[] = [
      { ...(sampleItems[0] as LightboxItem), name: longJapaneseName },
      ...(sampleItems.slice(1) as LightboxItem[]),
    ];
    const { messages } = renderLightbox({ items, locale: "ja" });
    const view = within(dialog());

    expect(view.getByRole("heading", { name: longJapaneseName })).toBeTruthy();
    expect(view.getByRole("img", { name: longJapaneseName })).toBeTruthy();
    expect(view.getByText(/3件中1件目/).textContent).toContain("2 KB");
    expect(view.getByRole("button", { name: messages.tickets.zoomIn })).toBeTruthy();
    expect(view.getByRole("button", { name: messages.tickets.previousAttachment })).toBeTruthy();
    expect(view.getByRole("button", { name: messages.tickets.nextAttachment })).toBeTruthy();
    expect(closeButtons(messages)).toHaveLength(2);
    const download = view.getByRole("link", { name: messages.tickets.downloadOriginal });
    expect(download.getAttribute("download")).toBe(longJapaneseName);

    fireEvent.click(view.getByRole("button", { name: messages.tickets.nextAttachment }));
    expect(view.getByRole("heading", { name: "仕様書.pdf" })).toBeTruthy();
    expect(view.getByText(/3件中2件目/)).toBeTruthy();
  });

  it("toLightboxItem shows the stored full-size file with a thumbnail and a forced download URL", () => {
    const item = toLightboxItem({
      id: "x-1",
      name: longJapaneseName,
      kind: "image",
      size: 4096,
      downloadUrl: "/api/attachments/x-1/download?v=1",
      previewUrl: "/api/attachments/x-1/thumb",
      uploadedBy: { name: "Ada" },
      uploadedAt: "2026-12-25",
    });
    renderLightbox({ items: [item] });
    const view = within(dialog());

    expect(view.getByRole("img", { name: longJapaneseName }).getAttribute("src")).toContain("/api/attachments/x-1/download?v=1");
    expect(document.querySelector('img[aria-hidden="true"]')?.getAttribute("src")).toBe("/api/attachments/x-1/thumb");
    expect(view.getByText(/4 KB/).textContent).toContain("Ada");
    expect(view.getByText(/4 KB/).textContent).toContain("2026-12-25");
    const download = view.getByRole("link", { name: en.tickets.downloadOriginal });
    expect(download.getAttribute("href")).toContain("/api/attachments/x-1/download?v=1&download=1");
    expect(download.getAttribute("download")).toBe(longJapaneseName);
  });
});
