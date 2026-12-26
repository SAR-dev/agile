// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProjectChatText } from "@/components/projects/project-chat-text";

afterEach(() => cleanup());

describe("ProjectChatText", () => {
  it("renders headings and joins wrapped paragraph lines", () => {
    render(<ProjectChatText text={"## Summary\nFirst line\nsecond line\n\nNext paragraph."} />);
    expect(screen.getByText("Summary").tagName).toBe("P");
    expect(screen.getByText("First line second line")).toBeTruthy();
    expect(screen.getByText("Next paragraph.")).toBeTruthy();
  });

  it("renders numbered lists in order", () => {
    const { container } = render(<ProjectChatText text={"1. One\n2. Two\n3. Three"} />);
    const items = container.querySelectorAll("ol li");
    expect([...items].map((li) => li.textContent)).toEqual(["One", "Two", "Three"]);
  });

  it("renders blockquotes and horizontal rules", () => {
    const { container } = render(<ProjectChatText text={"> quoted words\n\n---\nAfter"} />);
    expect(container.querySelector("blockquote")?.textContent).toBe("quoted words");
    expect(container.querySelector("hr")).not.toBeNull();
    expect(screen.getByText("After")).toBeTruthy();
  });

  it("renders fenced code, including a fence still streaming in", () => {
    const { container, rerender } = render(<ProjectChatText text={"```ts\nconst x = 1;\n```"} />);
    expect(container.querySelector("pre")?.textContent).toContain("const x = 1;");
    rerender(<ProjectChatText text={"```\npartial output"} />);
    expect(container.querySelector("pre")?.textContent).toContain("partial output");
  });

  it("links this project's ticket keys inside bold and renders inline code", () => {
    const { container } = render(<ProjectChatText text={"**ENG-2** and `code` and ENG-3"} projectKey="ENG" workspaceSlug="demo" />);
    expect(screen.getByRole("link", { name: "ENG-2" }).getAttribute("href")).toBe("/w/demo/tickets/ENG-2");
    expect(screen.getByRole("link", { name: "ENG-3" }).getAttribute("href")).toBe("/w/demo/tickets/ENG-3");
    expect(container.querySelector("code")?.textContent).toBe("code");
  });

  it("leaves ticket keys as plain text without a workspace slug or for other projects", () => {
    render(<ProjectChatText text={"ENG-2 and OTHER-9"} projectKey="ENG" workspaceSlug={null} />);
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();
    render(<ProjectChatText text={"OTHER-9"} projectKey="ENG" workspaceSlug="demo" />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
