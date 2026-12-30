// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SprintActions } from "@/components/board/sprint-actions";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  start: vi.fn(),
  complete: vi.fn(),
  refresh: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/app/actions/sprints", () => ({
  createSprintAction: (input: unknown) => mocks.create(input),
  startSprintAction: (input: unknown) => mocks.start(input),
  completeSprintAction: (input: unknown) => mocks.complete(input),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));
vi.mock("@/components/board/start-sprint-dialog", () => ({
  StartSprintDialog: ({
    trigger,
    onStart,
  }: {
    trigger: React.ReactNode;
    onStart: (data: { name: string }) => Promise<{ ok: boolean }>;
  }) => (
    <>
      {trigger}
      <button type="button" onClick={() => void onStart({ name: "Sprint 9" })}>
        stub-create
      </button>
    </>
  ),
}));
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
  mocks.create.mockResolvedValue({ ok: true, data: { name: "Sprint 9" } });
  mocks.start.mockResolvedValue({ ok: true, data: {} });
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
  it("offers create only when nothing is planned or active", () => {
    ui([]);
    expect(screen.getByRole("button", { name: en.board.createSprint })).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.board.startSprintNamed.replace("{name}", "Sprint 1") })).toBeNull();
  });

  it("creates a sprint through the dialog callback and refreshes", async () => {
    ui([]);
    fireEvent.click(screen.getByRole("button", { name: "stub-create" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ workspaceId: "w1", projectKey: "ENG", name: "Sprint 9" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.board.sprintPlanned.replace("{name}", "Sprint 9"));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("surfaces validation fields from a failed create without a toast", async () => {
    mocks.create.mockResolvedValueOnce({ ok: false, error: { message: "Bad", fields: { name: "taken" } } });
    ui([]);
    fireEvent.click(screen.getByRole("button", { name: "stub-create" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("toasts the message when a create fails without fields", async () => {
    mocks.create.mockResolvedValueOnce({ ok: false, error: { message: "Nope" } });
    ui([]);
    fireEvent.click(screen.getByRole("button", { name: "stub-create" }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Nope"));
  });

  it("toasts unexpected when a create throws", async () => {
    mocks.create.mockRejectedValueOnce(new Error("network"));
    ui([]);
    fireEvent.click(screen.getByRole("button", { name: "stub-create" }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(en.errors.unexpected));
  });

  it("starts the first planned sprint", async () => {
    ui([planned]);
    fireEvent.click(screen.getByRole("button", { name: en.board.startSprintNamed.replace("{name}", "Sprint 1") }));
    await waitFor(() => expect(mocks.start).toHaveBeenCalledWith({ workspaceId: "w1", projectKey: "ENG", sprintId: "s1" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.board.sprintStarted.replace("{name}", "Sprint 1"));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("reports a failed start", async () => {
    mocks.start.mockResolvedValueOnce({ ok: false, error: { message: "Another is active" } });
    ui([planned]);
    fireEvent.click(screen.getByRole("button", { name: en.board.startSprintNamed.replace("{name}", "Sprint 1") }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Another is active"));
    expect(mocks.refresh).not.toHaveBeenCalled();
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
