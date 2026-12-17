// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { controlVariants, defineControls, Playground } from "@/app/showcase/playground";
import {
  allPlaygrounds,
  ButtonPlaygrounds,
  buttonPlayground,
  CompositePlaygrounds,
  FeedbackPlaygrounds,
  FieldPlaygrounds,
  IssueCardPlaygrounds,
  OverlayPlaygrounds,
  StatusPlaygrounds,
} from "@/app/showcase/playground-demos";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

afterEach(cleanup);

// jsdom lacks the browser APIs Radix Popover and Select use to position themselves.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
});

type DemoProps = { tone: "calm" | "loud"; kind: "a" | "b" | "c" | "d" | "e" | "f"; flag: boolean; label: string; count: number };

const demo = defineControls<DemoProps>({
  controls: {
    tone: { type: "select", options: ["calm", "loud"] },
    kind: { type: "select", options: ["a", "b", "c", "d", "e", "f"] },
    flag: { type: "boolean" },
    label: { type: "text" },
    count: { type: "number", min: 0, max: 10 },
  },
  defaults: { tone: "calm", kind: "a", flag: false, label: "hello", count: 3 },
  render: (props) => <output data-testid="out">{JSON.stringify(props)}</output>,
});

function renderPlayground() {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <Playground title="Demo playground" definition={demo} />
    </NextIntlClientProvider>,
  );
}

const current = () => JSON.parse(screen.getByTestId("out").textContent ?? "{}") as DemoProps;

describe("defineControls typing", () => {
  it("rejects an option the prop does not accept", () => {
    defineControls<DemoProps>({
      ...demo,
      controls: {
        ...demo.controls,
        // @ts-expect-error "quiet" is not a valid DemoProps["tone"]
        tone: { type: "select", options: ["calm", "quiet"] },
      },
    });
  });
});

describe("Playground", () => {
  it("renders preview and controls with the defaults", () => {
    renderPlayground();
    expect(screen.getByRole("heading", { name: "Demo playground" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Preview" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Controls" })).toBeTruthy();
    expect(current()).toEqual(demo.defaults);
  });

  it("updates the preview from a toggle group, a switch, a text field and a number field", () => {
    renderPlayground();
    fireEvent.click(screen.getByRole("radio", { name: "loud" }));
    expect(current().tone).toBe("loud");

    fireEvent.click(screen.getByRole("switch", { name: "flag" }));
    expect(current().flag).toBe(true);

    fireEvent.change(screen.getByLabelText("label"), { target: { value: "bye" } });
    expect(current().label).toBe("bye");

    fireEvent.change(screen.getByLabelText("count"), { target: { value: "7" } });
    expect(current().count).toBe(7);
  });

  it("clamps numbers to min and max", () => {
    renderPlayground();
    fireEvent.change(screen.getByLabelText("count"), { target: { value: "99" } });
    expect(current().count).toBe(10);
    fireEvent.change(screen.getByLabelText("count"), { target: { value: "-4" } });
    expect(current().count).toBe(0);
  });

  it("keeps the value when the active toggle is clicked again", () => {
    renderPlayground();
    fireEvent.click(screen.getByRole("radio", { name: "calm" }));
    expect(current().tone).toBe("calm");
  });

  it("uses a select instead of a toggle group for more than four options", () => {
    renderPlayground();
    const controls = screen.getByRole("group", { name: "Controls" });
    expect(within(controls).getByRole("combobox", { name: "kind" })).toBeTruthy();
    expect(within(controls).queryByRole("radio", { name: "b" })).toBeNull();
  });

  it("Reset restores the defaults", () => {
    renderPlayground();
    fireEvent.click(screen.getByRole("radio", { name: "loud" }));
    fireEvent.click(screen.getByRole("switch", { name: "flag" }));
    fireEvent.change(screen.getByLabelText("label"), { target: { value: "changed" } });
    expect(current()).not.toEqual(demo.defaults);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(current()).toEqual(demo.defaults);
  });
});

describe("playground contract", () => {
  it("generates one variant per declared select option", () => {
    expect(controlVariants(demo)).toHaveLength(2 + 6);
  });

  it("renders every declared Button option without throwing", () => {
    const button = buttonPlayground("Create issue");
    const variants = controlVariants(button);
    expect(variants).toHaveLength(6 + 4);
    for (const props of variants) {
      const { unmount } = render(button.render(props, () => undefined));
      expect(screen.getByRole("button", { name: "Create issue" })).toBeTruthy();
      unmount();
    }
  });
});

describe("foundations playgrounds", () => {
  // Throws on a missing key, so a typo in a definition fails here instead of showing a key path on the page.
  const t = createTranslator({
    locale: "en",
    messages: en,
    namespace: "showcase.playground",
    onError: (error) => {
      throw error;
    },
  });
  const entries = allPlaygrounds((key) => t(key as Parameters<typeof t>[0]));

  it("covers the Button pilot, every Phase 2 primitive and every Phase 3 component, with unique titles", () => {
    expect(entries).toHaveLength(15 + 9);
    expect(new Set(entries.map((item) => item.title)).size).toBe(entries.length);
  });

  for (const item of entries) {
    it(`${item.title}: renders the defaults and every declared option without throwing`, () => {
      for (const preview of item.previews()) {
        const { unmount } = render(
          <NextIntlClientProvider locale="en" messages={en}>
            {preview}
          </NextIntlClientProvider>,
        );
        unmount();
      }
    });
  }

  it("mounts one playground section per entry through the gallery exports", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ButtonPlaygrounds />
        <FieldPlaygrounds />
        <StatusPlaygrounds />
        <FeedbackPlaygrounds />
        <CompositePlaygrounds />
        <IssueCardPlaygrounds />
        <OverlayPlaygrounds />
      </NextIntlClientProvider>,
    );
    for (const item of entries) expect(screen.getByRole("heading", { name: item.title })).toBeTruthy();
  });

  it("has the same playground keys in English and Japanese", () => {
    expect(Object.keys(ja.showcase.playground).sort()).toEqual(Object.keys(en.showcase.playground).sort());
  });
});

describe("foundations playground behaviour", () => {
  function mount(Group: () => React.ReactNode) {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Group />
      </NextIntlClientProvider>,
    );
  }
  const section = (name: string) => within(screen.getByRole("heading", { name }).closest("section") as HTMLElement);

  it("input: aria-invalid and disabled controls reach the preview field", () => {
    mount(FieldPlaygrounds);
    const input = section("Input playground");
    const field = input.getByRole("textbox", { name: "Sample input" });
    expect(field.getAttribute("aria-invalid")).not.toBe("true");
    fireEvent.click(input.getByRole("switch", { name: "aria-invalid" }));
    expect(field.getAttribute("aria-invalid")).toBe("true");
    fireEvent.click(input.getByRole("switch", { name: "disabled" }));
    expect((field as HTMLInputElement).disabled).toBe(true);
  });

  it("switch: the checked control re-seeds the preview switch", () => {
    mount(FieldPlaygrounds);
    const box = section("Switch playground");
    const preview = box.getByRole("switch", { name: "Email me about mentions" });
    expect(preview.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(box.getByRole("switch", { name: "checked" }));
    expect(box.getByRole("switch", { name: "Email me about mentions" }).getAttribute("aria-checked")).toBe("true");
  });

  it("progress: the value control updates aria-valuenow and is clamped to 100", () => {
    mount(FeedbackPlaygrounds);
    const box = section("Progress playground");
    fireEvent.change(box.getByLabelText("value"), { target: { value: "75" } });
    expect(box.getByRole("progressbar", { name: "Sprint progress" }).getAttribute("aria-valuenow")).toBe("75");
    fireEvent.change(box.getByLabelText("value"), { target: { value: "500" } });
    expect(box.getByRole("progressbar", { name: "Sprint progress" }).getAttribute("aria-valuenow")).toBe("100");
  });

  it("status lozenge: an empty label keeps the translated status, a typed label replaces it", () => {
    mount(StatusPlaygrounds);
    const box = section("Status lozenge playground");
    expect(box.getByText("To do")).toBeTruthy();
    fireEvent.change(box.getByLabelText("label"), { target: { value: "Parked" } });
    expect(box.getByText("Parked")).toBeTruthy();
  });

  it("empty state: the action and icon toggles show and hide their parts", () => {
    mount(FeedbackPlaygrounds);
    const box = section("Empty state playground");
    expect(box.getByRole("button", { name: "Clear filters" })).toBeTruthy();
    fireEvent.click(box.getByRole("switch", { name: "showAction" }));
    expect(box.queryByRole("button", { name: "Clear filters" })).toBeNull();
  });

  it("alert: the info variant is a status region and the icon toggle removes the icon", () => {
    mount(FeedbackPlaygrounds);
    const box = section("Alert playground");
    const alert = box.getByRole("status");
    expect(alert.querySelector("svg")).not.toBeNull();
    fireEvent.click(box.getByRole("switch", { name: "showIcon" }));
    expect(box.getByRole("status").querySelector("svg")).toBeNull();
  });
});

describe("composite playground behaviour", () => {
  function mount(Group: () => React.ReactNode) {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Group />
      </NextIntlClientProvider>,
    );
  }
  const section = (name: string) => within(screen.getByRole("heading", { name }).closest("section") as HTMLElement);

  it("stat tile: text controls change the tile and an empty hint removes it", () => {
    mount(CompositePlaygrounds);
    const box = section("Stat tile playground");
    expect(box.getByText("Open issues")).toBeTruthy();
    fireEvent.change(box.getByLabelText("value"), { target: { value: "99" } });
    expect(box.getByText("99")).toBeTruthy();
    expect(box.getByText("6 added this week")).toBeTruthy();
    fireEvent.change(box.getByLabelText("hint"), { target: { value: "" } });
    expect(box.queryByText("6 added this week")).toBeNull();
  });

  it("stepper: steps and current drive the step list and the current marker", () => {
    mount(CompositePlaygrounds);
    const box = section("Stepper playground");
    const items = () => box.getAllByRole("listitem");
    expect(items()).toHaveLength(3);
    expect(items()[1].getAttribute("aria-current")).toBe("step");
    fireEvent.change(box.getByLabelText("steps"), { target: { value: "5" } });
    expect(items()).toHaveLength(5);
    fireEvent.change(box.getByLabelText("current"), { target: { value: "3" } });
    expect(items()[3].getAttribute("aria-current")).toBe("step");
  });

  it("pagination: pages follow the total, and a list that fits one page explains why nothing renders", () => {
    mount(CompositePlaygrounds);
    const box = section("Pagination playground");
    expect(box.getByText("Page 1 of 5")).toBeTruthy();
    fireEvent.click(box.getByRole("button", { name: "Next page" }));
    expect(box.getByText("Page 2 of 5")).toBeTruthy();
    // Changing the list shape restarts on page 1.
    fireEvent.change(box.getByLabelText("pageSize"), { target: { value: "60" } });
    expect(box.getByText("Page 1 of 2")).toBeTruthy();
    fireEvent.change(box.getByLabelText("total"), { target: { value: "10" } });
    expect(box.queryByRole("navigation")).toBeNull();
    expect(box.getByText("Everything fits on one page, so Pagination renders nothing.")).toBeTruthy();
  });

  it("setup checklist: done marks the first steps and a step action advances it", () => {
    mount(CompositePlaygrounds);
    const box = section("Setup checklist playground");
    expect(box.getByText("1 of 4 done")).toBeTruthy();
    fireEvent.click(box.getByRole("button", { name: "Invite a teammate" }));
    expect(box.getByText("2 of 4 done")).toBeTruthy();
    fireEvent.click(box.getByRole("switch", { name: "showActions" }));
    expect(box.queryByRole("button", { name: "Plan a sprint" })).toBeNull();
    fireEvent.change(box.getByLabelText("steps"), { target: { value: "0" } });
    expect(box.getByText("All set. Nothing left to do here.")).toBeTruthy();
  });

  it("issue card: toggles show and hide the optional parts", () => {
    mount(IssueCardPlaygrounds);
    const box = section("Issue card playground");
    expect(box.getByText("Fix login redirect")).toBeTruthy();
    expect(box.queryByText("Blocked")).toBeNull();
    fireEvent.click(box.getByRole("switch", { name: "blocked" }));
    expect(box.getByText("Blocked")).toBeTruthy();
    fireEvent.click(box.getByRole("radio", { name: "long" }));
    expect(box.getByText(/Rate limit the login code endpoint/)).toBeTruthy();
    fireEvent.click(box.getByRole("switch", { name: "due" }));
    expect(box.getByRole("img", { name: "Due date: Dec 24" })).toBeTruthy();
    fireEvent.click(box.getByRole("switch", { name: "selected" }));
    expect(box.getByRole("button", { name: /Rate limit/ }).hasAttribute("data-selected")).toBe(true);
  });
});

describe("overlay playground behaviour", () => {
  function mount() {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <OverlayPlaygrounds />
      </NextIntlClientProvider>,
    );
  }
  const section = (name: string) => within(screen.getByRole("heading", { name }).closest("section") as HTMLElement);

  it("dialog: the open switch opens it, and closing from inside flips the switch back", () => {
    mount();
    const box = section("Dialog playground");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(box.getByRole("switch", { name: "open" }));
    expect(screen.getByRole("dialog", { name: "Archive project?" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(box.getByRole("switch", { name: "open" }).getAttribute("aria-checked")).toBe("false");
  });

  it("dialog: clicking the trigger opens it and the open switch follows", () => {
    mount();
    const box = section("Dialog playground");
    fireEvent.click(box.getByRole("button", { name: "Open dialog" }));
    // A modal dialog hides the rest of the page from the accessibility tree while it is open.
    expect(box.getByRole("switch", { name: "open", hidden: true }).getAttribute("aria-checked")).toBe("true");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(box.getByRole("switch", { name: "open" }).getAttribute("aria-checked")).toBe("false");
  });

  it("dialog: showClose removes the close button", () => {
    mount();
    const box = section("Dialog playground");
    fireEvent.click(box.getByRole("switch", { name: "open" }));
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" })).toBeTruthy();
    fireEvent.click(box.getByRole("switch", { name: "showClose", hidden: true }));
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("sheet: opens from the switch and closes with Escape", () => {
    mount();
    const box = section("Sheet playground");
    fireEvent.click(box.getByRole("switch", { name: "open" }));
    expect(screen.getByRole("dialog", { name: "Issue panel" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(box.getByRole("switch", { name: "open" }).getAttribute("aria-checked")).toBe("false");
  });

  it("popover: opens from the switch and the text control changes its content", () => {
    mount();
    const box = section("Popover playground");
    fireEvent.click(box.getByRole("switch", { name: "open" }));
    expect(screen.getByText("Pick a sprint to move this issue into.")).toBeTruthy();
    fireEvent.change(box.getByLabelText("content"), { target: { value: "Other text" } });
    expect(screen.getByText("Other text")).toBeTruthy();
  });

  it("select: the open switch opens the list, and disabled disables the trigger", () => {
    mount();
    const box = section("Select playground");
    fireEvent.click(box.getByRole("switch", { name: "open" }));
    expect(screen.getByRole("option", { name: "In progress" })).toBeTruthy();
    // The open list is modal too: Escape closes it and the switch follows.
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    expect(screen.queryByRole("option", { name: "In progress" })).toBeNull();
    expect(box.getByRole("switch", { name: "open" }).getAttribute("aria-checked")).toBe("false");
    fireEvent.click(box.getByRole("switch", { name: "disabled" }));
    expect((box.getByRole("combobox", { name: "Status" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
