// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { controlVariants, defineControls, Playground } from "@/app/showcase/playground";
import { buttonPlayground } from "@/app/showcase/playground-demos";
import en from "@/messages/en.json";

afterEach(cleanup);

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
      const { unmount } = render(button.render(props));
      expect(screen.getByRole("button", { name: "Create issue" })).toBeTruthy();
      unmount();
    }
  });
});
