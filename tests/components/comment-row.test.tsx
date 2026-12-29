// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Pencil } from "lucide-react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommentActions } from "@/components/comments/comment-actions";
import { CommentComposerFrame } from "@/components/comments/comment-composer-frame";
import { CommentReplyList } from "@/components/comments/comment-reply-list";
import { CommentRow } from "@/components/comments/comment-row";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const wrap = (node: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets }}>
      {node}
    </NextIntlClientProvider>,
  );
const author = { id: "u1", name: "Rafi" };
const CREATED = "2020-01-02T10:00:00.000Z";

describe("CommentRow", () => {
  it("renders a root comment unboxed, with meta and body", () => {
    const { container } = wrap(
      <CommentRow id="c1" author={author} createdAt={CREATED}>
        <p>Body text</p>
      </CommentRow>,
    );
    const row = container.querySelector('[data-slot="comment-item"]') as HTMLElement;
    expect(row).toBeTruthy();
    // Unboxed: no border, ring, shadow or card background on the row itself.
    expect(row.className).not.toMatch(/\b(border|ring|shadow)\b/);
    expect(row.className).not.toContain("bg-card");
    expect(container.querySelector('[data-slot="comment-meta"]')?.textContent).toContain("Rafi");
    expect(container.querySelector("time")?.getAttribute("datetime")).toBe(CREATED);
    expect(screen.getByText("Body text")).toBeTruthy();
  });

  it("renders a reply variant with the tombstone and hides its actions when deleted", () => {
    const { container } = wrap(
      <CommentRow
        id="c2"
        variant="reply"
        author={author}
        createdAt={CREATED}
        deletedLabel="(deleted)"
        deletedText="This reply was deleted."
        actions={<button type="button">never</button>}
      />,
    );
    expect(container.querySelector('[data-slot="comment-reply"]')).toBeTruthy();
    expect(screen.getByText("(deleted)")).toBeTruthy();
    expect(screen.getByText("This reply was deleted.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "never" })).toBeNull();
  });

  it("shows the anchor quote and resolved marker, and mutes the body of a resolved thread", () => {
    wrap(
      <CommentRow id="c3" author={author} createdAt={CREATED} resolvedLabel="Resolved" quote="The anchored sentence" muted>
        <p>Body text</p>
      </CommentRow>,
    );
    expect(screen.getByText(/The anchored sentence/)).toBeTruthy();
    expect(screen.getByText("Resolved")).toBeTruthy();
    expect(screen.getByText("Body text").parentElement?.className).toContain("text-muted-foreground");
  });

  it("exposes the permalink highlight as data, not a ring", () => {
    const { container } = wrap(
      <CommentRow id="c4" author={author} createdAt={CREATED} highlighted>
        <p>Focused</p>
      </CommentRow>,
    );
    const row = container.querySelector('[data-slot="comment-item"]') as HTMLElement;
    expect(row.getAttribute("data-highlighted")).toBe("true");
    expect(row.className).not.toMatch(/\b(ring|border)\b/);
  });
});

describe("CommentActions", () => {
  it("puts the actions in one line and runs the chosen menu item", () => {
    const onEdit = vi.fn();
    const onReply = vi.fn();
    wrap(
      <CommentRow
        id="c5"
        author={author}
        createdAt={CREATED}
        actions={<CommentActions onReply={onReply} menu={[{ id: "edit", label: "Edit", icon: Pencil, onSelect: onEdit }]} />}
      >
        <p>Body</p>
      </CommentRow>,
    );
    fireEvent.click(screen.getByRole("button", { name: en.tickets.replyToComment }));
    expect(onReply).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("button", { name: en.tickets.moreActions }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
});

describe("CommentReplyList", () => {
  it("previews two replies and offers the full thread", () => {
    const onToggle = vi.fn();
    wrap(
      <CommentReplyList total={5} loaded={2} expanded={false} hasOlder onToggle={onToggle}>
        <p>reply one</p>
        <p>reply two</p>
      </CommentReplyList>,
    );
    expect(screen.getByText("reply one")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.tickets.viewAllReplies.replace("{count}", "5") }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: en.tickets.showOlderReplies })).toBeNull();
  });

  it("offers older replies and fewer once expanded", () => {
    const onLoadOlder = vi.fn();
    wrap(
      <CommentReplyList total={5} loaded={4} expanded hasOlder onLoadOlder={onLoadOlder}>
        <p>reply</p>
      </CommentReplyList>,
    );
    fireEvent.click(screen.getByRole("button", { name: en.tickets.showOlderReplies }));
    expect(onLoadOlder).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: en.tickets.showFewerReplies })).toBeTruthy();
  });
});

describe("CommentComposerFrame", () => {
  it("draws no box and focuses the editor when its empty space is clicked", () => {
    const { container } = render(
      <CommentComposerFrame>
        <div contentEditable suppressContentEditableWarning>
          editor
        </div>
      </CommentComposerFrame>,
    );
    const frame = container.querySelector('[data-slot="comment-composer"]') as HTMLElement;
    expect(frame.className).not.toMatch(/\bborder\b|\bbg-/);
    fireEvent.click(frame);
    expect(document.activeElement).toBe(container.querySelector('[contenteditable="true"]'));
  });
});
