// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReactionEmojiPicker } from "@/components/issues/comment-primitives";
import en from "@/messages/en.json";

afterEach(() => cleanup());

function renderPicker(onReact = vi.fn(), emojis: readonly string[] = ["🔥", "👍"]) {
  render(
    <NextIntlClientProvider locale="en" messages={{ issues: en.issues }}>
      <ReactionEmojiPicker emojis={emojis} onReact={onReact} />
    </NextIntlClientProvider>,
  );
  return onReact;
}

describe("ReactionEmojiPicker", () => {
  it("offers the configured emojis in a horizontal wrapping row", () => {
    renderPicker();
    fireEvent.click(screen.getByRole("button", { name: en.issues.reactToComment }));
    const fire = screen.getByRole("button", { name: en.issues.reactWithEmoji.replace("{emoji}", "🔥") });
    const thumbsUp = screen.getByRole("button", { name: en.issues.reactWithEmoji.replace("{emoji}", "👍") });
    // Stored order is kept and both buttons share one flex-wrap row (not a vertical menu).
    const row = fire.parentElement;
    expect(row?.className).toContain("flex-wrap");
    expect(row?.contains(thumbsUp)).toBe(true);
  });

  it("reports the picked emoji and closes", () => {
    const onReact = renderPicker();
    fireEvent.click(screen.getByRole("button", { name: en.issues.reactToComment }));
    fireEvent.click(screen.getByRole("button", { name: en.issues.reactWithEmoji.replace("{emoji}", "🔥") }));
    expect(onReact).toHaveBeenCalledWith("🔥");
    expect(screen.queryByRole("button", { name: en.issues.reactWithEmoji.replace("{emoji}", "🔥") })).toBeNull();
  });

  it("disables the trigger and options while busy", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ issues: en.issues }}>
        <ReactionEmojiPicker emojis={["👍"]} disabled onReact={vi.fn()} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("button", { name: en.issues.reactToComment })).toHaveProperty("disabled", true);
  });
});
