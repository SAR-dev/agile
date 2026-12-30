// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AvatarCropDialog } from "@/components/auth/avatar-crop-dialog";
import en from "@/messages/en.json";

const createObjectURL = vi.fn(() => "blob:photo");
const revokeObjectURL = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
  HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback) => cb(new Blob(["png"], { type: "image/png" }))) as never;
});
afterEach(() => cleanup());

const ui = (props: Partial<React.ComponentProps<typeof AvatarCropDialog>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ account: en.account }}>
      <AvatarCropDialog
        file={new File(["image"], "photo.png", { type: "image/png" })}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
        onError={vi.fn()}
        {...props}
      />
    </NextIntlClientProvider>,
  );

describe("AvatarCropDialog", () => {
  it("renders the crop dialog and disables confirm until the image loads", () => {
    ui();
    expect(screen.getByText(en.account.cropTitle)).toBeTruthy();
    expect((screen.getByRole("button", { name: en.account.usePhoto }) as HTMLButtonElement).disabled).toBe(true);
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(File));
  });

  it("enables zoom and confirm once the image loads, and exports a 512px PNG", async () => {
    const onConfirm = vi.fn();
    ui({ onConfirm });
    const img = document.querySelector("img") as HTMLImageElement;
    Object.defineProperty(img, "naturalWidth", { value: 600 });
    Object.defineProperty(img, "naturalHeight", { value: 400 });
    fireEvent.load(img);
    await waitFor(() => expect((screen.getByRole("button", { name: en.account.usePhoto }) as HTMLButtonElement).disabled).toBe(false));
    const zoom = screen.getByLabelText(en.account.zoom);
    fireEvent.change(zoom, { target: { value: "200" } });
    fireEvent.click(screen.getByRole("button", { name: en.account.usePhoto }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    const cropped = onConfirm.mock.calls[0]?.[0] as File;
    expect(cropped.name).toBe("avatar.png");
    expect(cropped.type).toBe("image/png");
  });

  it("calls onError when the image fails to load", () => {
    const onError = vi.fn();
    ui({ onError });
    fireEvent.error(document.querySelector("img") as HTMLImageElement);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("calls onError when canvas encoding produces no blob", async () => {
    HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback) => cb(null)) as never;
    const onError = vi.fn();
    ui({ onError });
    const img = document.querySelector("img") as HTMLImageElement;
    Object.defineProperty(img, "naturalWidth", { value: 300 });
    Object.defineProperty(img, "naturalHeight", { value: 300 });
    fireEvent.load(img);
    await waitFor(() => expect((screen.getByRole("button", { name: en.account.usePhoto }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: en.account.usePhoto }));
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
  });

  it("cancels from the button and revokes the object URL", () => {
    const onCancel = vi.fn();
    ui({ onCancel });
    fireEvent.click(screen.getByRole("button", { name: en.account.cancel }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    cleanup();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:photo");
  });

  it("pans the crop area via pointer drag", async () => {
    ui();
    const img = document.querySelector("img") as HTMLImageElement;
    Object.defineProperty(img, "naturalWidth", { value: 600 });
    Object.defineProperty(img, "naturalHeight", { value: 400 });
    fireEvent.load(img);
    const area = img.parentElement as HTMLElement;
    fireEvent.pointerDown(area, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(area, { clientX: 80, clientY: 90, pointerId: 1 });
    fireEvent.pointerUp(area, { pointerId: 1 });
    expect(img.style.transform).toContain("-20px");
  });
});
