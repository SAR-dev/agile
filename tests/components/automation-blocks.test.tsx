// @vitest-environment jsdom
// biome-ignore-all lint/suspicious/noThenProperty: `then` is the stored name of an `if` branch
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ConditionBuilder } from "@/components/automations/condition-builder";
import { type ActionRow, type ConditionRow, fromActionRows, fromConditionRows, toActionRows } from "@/lib/automations/form";
import en from "@/messages/en.json";

afterEach(cleanup);

let saved: { conditions: ConditionRow[]; actions: ActionRow[] };

function Builder({ start }: { start: ActionRow[] }) {
  const [conditions, setConditions] = React.useState<ConditionRow[]>([]);
  const [actions, setActions] = React.useState(start);
  saved = { conditions, actions };
  return (
    <ConditionBuilder
      allowGroups
      conditions={conditions}
      actions={actions}
      fieldOptions={[{ value: "priority", label: "Priority" }]}
      actionOptions={[{ value: "add_comment", label: "Comment" }]}
      onConditionsChange={setConditions}
      onActionsChange={setActions}
    />
  );
}

const setup = (start: ActionRow[] = []) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <Builder start={start} />
    </NextIntlClientProvider>,
  );

describe("ConditionBuilder groups and blocks", () => {
  it("adds an any-of group", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Add any-of group" }));
    expect(screen.getByText("Any of these")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "low" } });
    expect(fromConditionRows(saved.conditions)).toEqual([{ any: [{ field: "priority", op: "eq", value: "low" }] }]);
  });

  it("edits a branch of an if block without losing the rest", () => {
    setup(
      toActionRows([
        { type: "if", conditions: [{ field: "priority", op: "eq", value: "low" }], then: [{ type: "add_comment", body: "a" }], else: [] },
      ]),
    );
    // One "Add action" per list: the rule's, Then and Otherwise.
    const buttons = screen.getAllByRole("button", { name: "Add action" });
    expect(buttons).toHaveLength(3);
    fireEvent.click(buttons[2] as HTMLElement);
    expect(saved.actions[0]?.else).toHaveLength(1);
    expect(fromActionRows(saved.actions)[0]).toMatchObject({ then: [{ type: "add_comment", body: "a" }] });
  });
});
