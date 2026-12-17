// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AvatarUploader } from "@/components/auth/avatar-uploader";
import en from "@/messages/en.json";

afterEach(cleanup);

// jsdom has no object URLs; the crop dialog only needs stable fake ones here.
URL.createObjectURL = vi.fn(() => "blob:mock-photo");
URL.revokeObjectURL = vi.fn();

function renderUploader(src: string | null = null, onUpload = vi.fn(async () => ({ ok: true }))) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AvatarUploader
        user={{ id: "u-ana", name: "Ana Novak" }}
        src={src}
        onUpload={onUpload}
        onRemove={vi.fn(async () => ({ ok: true }))}
      />
    </NextIntlClientProvider>,
  );
}

const PNG_BYTES = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmjNAAAAABJRU5ErkJggg==", "base64");

describe("AvatarUploader", () => {
  it("falls back to initials when there is no photo", () => {
    renderUploader();
    expect(screen.getByText("AN")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Upload photo/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
  });

  it("shows the uploaded photo with replace and remove actions", () => {
    renderUploader("/api/users/u-ana/avatar?v=abc.png");
    // Radix keeps the fallback mounted until the image loads (never in jsdom), so assert the actions instead of the <img>.
    expect(screen.getByRole("button", { name: /Replace photo/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
  });

  it("rejects an unsupported type inline", () => {
    renderUploader();
    const input = screen.getByLabelText("Choose a profile photo");
    fireEvent.change(input, {
      target: { files: [new File(["<svg/>"], "bad.svg", { type: "image/svg+xml" })] },
    });
    expect(screen.getByRole("alert").textContent).toContain("Use a PNG, JPG or WebP image.");
  });

  it("rejects an oversized image inline", () => {
    renderUploader();
    const input = screen.getByLabelText("Choose a profile photo");
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.png", { type: "image/png" })] },
    });
    expect(screen.getByRole("alert").textContent).toContain("The image must be 2 MB or smaller.");
  });

  it("opens the crop dialog for a valid image instead of uploading it raw", () => {
    const onUpload = vi.fn(async () => ({ ok: true }));
    renderUploader(null, onUpload);
    const input = screen.getByLabelText("Choose a profile photo");
    fireEvent.change(input, {
      target: { files: [new File([PNG_BYTES], "ok.png", { type: "image/png" })] },
    });
    expect(screen.getByText("Crop photo")).toBeTruthy();
    expect(onUpload).not.toHaveBeenCalled();
  });
});
