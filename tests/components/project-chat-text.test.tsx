// @vitest-environment jsdom
import { cleanup, type RenderOptions, render as renderBare, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ProjectChatText } from "@/components/projects/project-chat-text";
import messages from "@/messages/en.json";

const WithMessages = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={messages}>
    {children}
  </NextIntlClientProvider>
);
const render = (ui: React.ReactElement, options?: RenderOptions) => renderBare(ui, { wrapper: WithMessages, ...options });

afterEach(() => cleanup());

describe("ProjectChatText", () => {
  it("renders headings and keeps single line breaks", () => {
    render(<ProjectChatText text={"## Summary\nFirst line\nsecond line\n\nNext paragraph."} />);
    expect(screen.getByText("Summary").tagName).toBe("H4");
    expect(screen.getByText(/First line/).querySelector("br")).not.toBeNull();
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

  it("renders a table, keeping a pipe inside code in its cell", () => {
    const { container } = render(
      <ProjectChatText
        text={"| Key | Note |\n|:---|---:|\n| ENG-2 | `a|b` and x\\|y |\n| only |\nAfter"}
        projectKey="ENG"
        workspaceSlug="demo"
      />,
    );
    expect([...container.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["Key", "Note"]);
    expect([...container.querySelectorAll("tbody td")].map((td) => td.textContent)).toEqual(["ENG-2", "a|b and x|y", "only", ""]);
    expect(screen.getByRole("link", { name: "ENG-2" })).toBeTruthy();
    expect(screen.getByText("After").tagName).toBe("P");
  });

  it("leaves a table that is still streaming as text", () => {
    const { container, rerender } = render(<ProjectChatText text={"| A | B |"} />);
    expect(container.querySelector("table")).toBeNull();
    rerender(<ProjectChatText text={"| A | B |\n|--"} />);
    expect(container.querySelector("table")).toBeNull();
  });

  it("links http and https only, in a new tab with the address as tooltip", () => {
    render(<ProjectChatText text={"[Docs ENG-2](https://example.com/a_(b)) done"} projectKey="ENG" workspaceSlug="demo" />);
    const link = screen.getByRole("link", { name: "Docs ENG-2" });
    expect(link.getAttribute("href")).toBe("https://example.com/a_(b)");
    expect(link.getAttribute("title")).toBe("https://example.com/a_(b)");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it.each(["[x](javascript:alert(1))", "[x](data:text/html,hi)", "[x](//example.com)", "[x](/w/demo)", "![x](https://example.com/a.png)"])(
    "keeps %s as plain text",
    (text) => {
      const { container } = render(<ProjectChatText text={text} />);
      expect(container.querySelector("a, img")).toBeNull();
      expect(container.textContent).toBe(text);
    },
  );

  it("renders single-asterisk italics, also inside Japanese text", () => {
    const { container } = render(<ProjectChatText text={"An *important* note。これは*重要*です。**bold**"} />);
    expect([...container.querySelectorAll("em")].map((em) => em.textContent)).toEqual(["important", "重要"]);
    expect(container.querySelector("strong")?.textContent).toBe("bold");
  });

  it.each(["snake_case_name and _word_", "2*3*4", "2 * 3 * 4", "*.ts and *.js", "*.ts uses `a*`", "half *written", "half **bold*"])(
    "leaves %s without italics",
    (text) => {
      const { container } = render(<ProjectChatText text={text} />);
      expect(container.querySelector("em")).toBeNull();
    },
  );

  it("keeps numbering across blank lines, code and continuation lines, and nests bullets", () => {
    const { container } = render(
      <ProjectChatText text={"1. One\n\n   ```sh\n   ls\n   ```\n2. Two\n   more\n\n3. Three\n\n- a\n  - child"} />,
    );
    expect(container.querySelectorAll("ol")).toHaveLength(1);
    expect(container.querySelectorAll("ol > li")).toHaveLength(3);
    expect(container.querySelector("ul ul li")?.textContent).toBe("child");
  });

  it("renders strikethrough, underscore bold and bare addresses, and skips keys inside words", () => {
    const { container } = render(
      <ProjectChatText text={"~~old~~ __new__ https://example.comです XENG-1 は**「重要」**です"} projectKey="ENG" workspaceSlug="demo" />,
    );
    expect(container.querySelector("del")?.textContent).toBe("old");
    expect([...container.querySelectorAll("strong")].map((el) => el.textContent)).toEqual(["new", "「重要」"]);
    expect(screen.getAllByRole("link").map((el) => el.getAttribute("href"))).toEqual(["https://example.com"]);
  });
});
