// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SprintActions } from "@/components/board/sprint-actions";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  complete: vi.fn(),
  refresh: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/app/actions/sprints", () => ({
  completeSprintAction: (input: unknown) => mocks.complete(input),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));
vi.mock("@/components/board/complete-sprint-dialog", () => ({
  CompleteSprintDialog: ({
    onComplete,
  }: {
    sprintName: string;
    incompleteCount: number;
    availableSprints: unknown[];
    onComplete: (choice: { disposition: string }) => Promise<boolean>;
  }) => (
    <button type="button" onClick={() => void onComplete({ disposition: "backlog" })}>
      stub-complete
    </button>
  ),
}));

const planned = { id: "s1", name: "Sprint 1", state: "planned" as const };
const active = { id: "s2", name: "Sprint 2", state: "active" as const };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.complete.mockResolvedValue({ ok: true, data: { completed: 3, moved: 1 } });
});

afterEach(() => cleanup());

const ui = (
  sprints: React.ComponentProps<typeof SprintActions>["sprints"],
  extra: Partial<React.ComponentProps<typeof SprintActions>> = {},
) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ board: en.board, errors: en.errors, common: en.common }}>
      <SprintActions workspaceId="w1" projectKey="ENG" sprints={sprints} {...extra} />
    </NextIntlClientProvider>,
  );

describe("SprintActions", () => {
  it("renders nothing without an active sprint: creating and starting live on the Sprints page", () => {
    ui([planned]);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("completes the active sprint through the dialog callback", async () => {
    ui([active, planned]);
    fireEvent.click(screen.getByRole("button", { name: "stub-complete" }));
    await waitFor(() =>
      expect(mocks.complete).toHaveBeenCalledWith({ workspaceId: "w1", projectKey: "ENG", sprintId: "s2", disposition: "backlog" }),
    );
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("reports a failed completion", async () => {
    mocks.complete.mockResolvedValueOnce({ ok: false, error: { message: "Stale" } });
    ui([active]);
    fireEvent.click(screen.getByRole("button", { name: "stub-complete" }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Stale"));
  });
});
