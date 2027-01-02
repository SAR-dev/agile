// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const { createTicket, optionsAction, toastCustom, toastError, refresh, push } = vi.hoisted(() => ({
  createTicket: vi.fn(),
  optionsAction: vi.fn(),
  toastCustom: vi.fn(),
  toastError: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
}));

// A native select stands in for the Radix one, which jsdom cannot drive.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: React.ReactNode }) => (
    <select value={value} onChange={(event) => onValueChange(event.target.value)}>
      {children}
    </select>
  ),
  SelectContent: ({ children }: { children: React.ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
  SelectTrigger: ({ children, ...props }: React.ComponentProps<"button">) => (
    <button type="button" {...props}>
      {children}
    </button>
  ),
  SelectValue: () => null,
}));
vi.mock("@/components/tickets/pickers/option-picker", () => ({
  OptionPicker: ({
    label,
    options,
    value,
    onValueChange,
    id,
    ariaInvalid,
    ariaDescribedBy,
  }: {
    label: string;
    options: { value: string; label: string }[];
    value?: string;
    onValueChange?: (value: string) => void;
    id?: string;
    ariaInvalid?: boolean;
    ariaDescribedBy?: string;
  }) => (
    <select
      id={id}
      aria-label={label}
      aria-invalid={ariaInvalid || undefined}
      aria-describedby={ariaDescribedBy}
      value={value ?? ""}
      onChange={(event) => onValueChange?.(event.target.value)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}));
vi.mock("@/app/actions/tickets", () => ({ createTicketAction: createTicket, createTicketOptionsAction: optionsAction }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }) }));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    custom: toastCustom,
    error: toastError,
    success: vi.fn(),
    dismiss: vi.fn(),
  }),
}));

import { CreateTicketDialog } from "@/components/tickets/create-ticket-dialog";
import { draftKey } from "@/components/tickets/create-ticket-draft";

const WORKSPACE = "ws-1";
const PROJECT = "ENG";

const defaultOptions = {
  projects: [
    { key: "ENG", name: "Engineering" },
    { key: "OPS", name: "Operations" },
  ],
  statuses: [],
  releases: [],
  components: [],
  people: [
    { id: "u-ada", name: "Ada", email: "ada@example.test", avatarUrl: null },
    { id: "u-mo", name: "Mo", email: "mo@example.test", avatarUrl: null },
  ],
  sprints: [{ id: "s-1", name: "Sprint 1", state: "active" as const }],
  labels: [],
  parents: [{ id: "t-1", key: "ENG", number: 1, title: "Epic", projectKey: "ENG" }],
  types: [
    { id: "ty-task", key: "task", name: "Task", color: "task", parentRule: "none" as const, rank: "a0", archived: false },
    { id: "ty-sub", key: "subtask", name: "Subtask", color: "task", parentRule: "subtask" as const, rank: "a1", archived: false },
  ],
  fields: [],
  templates: [],
};

const okResult = (number = 42) => ({ ok: true as const, data: { id: "created-1", projectKey: PROJECT, number } });

function renderDialog(props: Partial<React.ComponentProps<typeof CreateTicketDialog>> = {}, locale: "en" | "ja" = "en") {
  const messages = locale === "ja" ? ja : en;
  const onOpenChange = vi.fn();
  render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <CreateTicketDialog
        open
        onOpenChange={onOpenChange}
        workspaceId={WORKSPACE}
        projectKey={PROJECT}
        projects={defaultOptions.projects}
        people={defaultOptions.people}
        sprints={defaultOptions.sprints}
        parents={defaultOptions.parents}
        types={defaultOptions.types}
        {...props}
      />
    </NextIntlClientProvider>,
  );
  return { onOpenChange, messages };
}

const summary = (messages = en) => screen.getByRole("textbox", { name: messages.tickets.summary });
const description = (messages = en) => screen.getByRole("textbox", { name: messages.tickets.description });
const createButton = (messages = en) => screen.getByRole("button", { name: messages.tickets.createTicket });
const typeSummary = (value: string, messages = en) => fireEvent.change(summary(messages), { target: { value } });

beforeAll(() => {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
});

beforeEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
  optionsAction.mockResolvedValue({ ok: true, data: defaultOptions });
  createTicket.mockResolvedValue(okResult());
});

afterEach(() => cleanup());

describe("validation", () => {
  it("does not offer estimate points in the quick create form", () => {
    renderDialog();
    expect(screen.queryByText(en.tickets.estimatePoints)).toBeNull();
  });

  it("disables Create until the summary has non-whitespace text", () => {
    renderDialog();
    expect((createButton() as HTMLButtonElement).disabled).toBe(true);
    typeSummary("   ");
    expect((createButton() as HTMLButtonElement).disabled).toBe(true);
    typeSummary("Fix login redirect");
    expect((createButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it("requires a summary on Enter and focuses the summary instead of calling the server", async () => {
    renderDialog();
    typeSummary("   ");
    await act(async () => {
      fireEvent.keyDown(summary(), { key: "Enter" });
    });
    expect(screen.getByText(en.tickets.summaryRequired)).toBeTruthy();
    expect(summary().getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(summary());
    expect(createTicket).not.toHaveBeenCalled();
  });
});

describe("saving", () => {
  it("submits trimmed values, closes the dialog, refreshes and confirms the new key", async () => {
    const onCreate = vi.fn();
    const { onOpenChange } = renderDialog({ onCreate });
    typeSummary("  Fix login redirect  ");
    fireEvent.change(description(), { target: { value: "  Steps to reproduce  " } });
    fireEvent.change(screen.getByLabelText(en.tickets.assignee), { target: { value: "u-ada" } });
    fireEvent.change(screen.getByLabelText(en.tickets.sprint), { target: { value: "s-1" } });
    fireEvent.change(screen.getByLabelText(en.tickets.dueDate), { target: { value: "2026-12-31" } });

    await act(async () => {
      fireEvent.click(createButton());
    });

    expect(createTicket).toHaveBeenCalledTimes(1);
    expect(createTicket).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WORKSPACE,
        projectKey: PROJECT,
        title: "Fix login redirect",
        description: "Steps to reproduce",
        assigneeId: "u-ada",
        sprintId: "s-1",
        dueDate: "2026-12-31",
      }),
    );
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate.mock.calls[0]?.[0].title).toBe("Fix login redirect");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(toastCustom).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(draftKey(WORKSPACE, PROJECT))).toBeNull();
  });

  it("keeps the dialog and typed input open when the server returns field errors, then recovers on retry", async () => {
    createTicket
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "validation", message: "Check the fields", fields: { title: "Title is too long", dueDate: "Invalid date" } },
      })
      .mockResolvedValueOnce(okResult(43));
    const { onOpenChange } = renderDialog();
    typeSummary("A very long summary");
    fireEvent.change(screen.getByLabelText(en.tickets.dueDate), { target: { value: "not-a-date" } });

    await act(async () => {
      fireEvent.keyDown(summary(), { key: "Enter" });
    });

    expect(screen.getByText("Title is too long")).toBeTruthy();
    expect(screen.getByText("Invalid date")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Check the fields");
    expect(summary().getAttribute("aria-invalid")).toBe("true");
    expect((summary() as HTMLInputElement).value).toBe("A very long summary");
    expect(onOpenChange).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.tickets.createTicket }));
    });
    expect(createTicket).toHaveBeenCalledTimes(2);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("surfaces a permission-denied save without discarding what the user typed", async () => {
    createTicket.mockResolvedValueOnce({
      ok: false,
      error: { code: "forbidden", message: "You cannot create tickets in this project" },
    });
    const { onOpenChange } = renderDialog();
    typeSummary("Blocked request");

    await act(async () => {
      fireEvent.click(createButton());
    });

    expect(screen.getByRole("alert").textContent).toBe("You cannot create tickets in this project");
    expect((summary() as HTMLInputElement).value).toBe("Blocked request");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("shows the generic error when the save throws", async () => {
    createTicket.mockRejectedValueOnce(new Error("network down"));
    renderDialog();
    typeSummary("Will fail");

    await act(async () => {
      fireEvent.click(createButton());
    });

    expect(screen.getByRole("alert").textContent).toBe(en.errors.unexpected);
    expect((summary() as HTMLInputElement).value).toBe("Will fail");
  });

  it("blocks double submit while a save is in flight and keeps the dialog open", async () => {
    let resolveSave!: (value: ReturnType<typeof okResult>) => void;
    createTicket.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );
    const onCreate = vi.fn();
    const { onOpenChange } = renderDialog({ onCreate });
    typeSummary("Only once");
    const submit = createButton();

    await act(async () => {
      fireEvent.click(submit);
    });
    expect(createTicket).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: en.tickets.creating }).hasAttribute("disabled")).toBe(true);
    expect(summary().hasAttribute("disabled")).toBe(true);

    // A second click, Enter and Cancel cannot submit or dismiss mid-flight.
    await act(async () => {
      fireEvent.click(submit);
      fireEvent.keyDown(summary(), { key: "Enter" });
      fireEvent.click(screen.getByRole("button", { name: en.tickets.cancel }));
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    });
    expect(createTicket).toHaveBeenCalledTimes(1);
    expect(onCreate).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();

    await act(async () => {
      resolveSave(okResult(44));
    });
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("creates only once on Ctrl+Enter from the summary", async () => {
    renderDialog();
    typeSummary("Shortcut ticket");
    await act(async () => {
      fireEvent.keyDown(summary(), { key: "Enter", ctrlKey: true });
    });
    expect(createTicket).toHaveBeenCalledTimes(1);
    expect(createTicket.mock.calls[0]?.[0].title).toBe("Shortcut ticket");
  });
});

describe("long text and Japanese input", () => {
  it("submits a long trimmed summary and caps the description at 20000 characters", async () => {
    renderDialog();
    const longTitle = `${"A".repeat(255)}  `;
    const longDescription = "B".repeat(20_000);
    typeSummary(longTitle);
    fireEvent.change(description(), { target: { value: longDescription } });
    expect(description().getAttribute("maxlength")).toBe("20000");

    await act(async () => {
      fireEvent.click(createButton());
    });
    expect(createTicket.mock.calls[0]?.[0].title).toHaveLength(255);
    expect(createTicket.mock.calls[0]?.[0].description).toHaveLength(20_000);
  });

  it("preserves Japanese input and shows localized validation and server errors", async () => {
    const { messages } = renderDialog({}, "ja");
    const title = "ログイン画面の不具合を修正";
    typeSummary("   ", messages);
    await act(async () => {
      fireEvent.keyDown(summary(messages), { key: "Enter" });
    });
    expect(screen.getByText(messages.tickets.summaryRequired)).toBeTruthy();

    typeSummary(title, messages);
    fireEvent.change(description(messages), { target: { value: "日本語の説明文" } });
    createTicket.mockResolvedValueOnce({ ok: false, error: { code: "validation", message: "件名が長すぎます", fields: {} } });

    await act(async () => {
      fireEvent.click(createButton(messages));
    });
    expect(screen.getByRole("alert").textContent).toBe("件名が長すぎます");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: messages.tickets.createTicket }));
    });
    expect(createTicket).toHaveBeenLastCalledWith(expect.objectContaining({ title, description: "日本語の説明文" }));
  });
});

describe("drafts and defaults", () => {
  it("restores a saved draft on reopen and clears it after a successful create", async () => {
    const { onOpenChange } = renderDialog();
    typeSummary("Half-finished work");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.tickets.cancel }));
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(JSON.parse(window.localStorage.getItem(draftKey(WORKSPACE, PROJECT)) ?? "{}").title).toBe("Half-finished work");

    cleanup();
    renderDialog();
    expect((summary() as HTMLInputElement).value).toBe("Half-finished work");
    await act(async () => {
      fireEvent.click(createButton());
    });
    expect(window.localStorage.getItem(draftKey(WORKSPACE, PROJECT))).toBeNull();
  });

  it("lets defaultTitle and defaultType win over the stored draft", () => {
    window.localStorage.setItem(
      draftKey(WORKSPACE, PROJECT),
      JSON.stringify({ title: "Old draft", type: "bug", priority: "low", description: "" }),
    );
    renderDialog({ defaultTitle: "Typed inline", defaultType: "subtask" });
    expect((summary() as HTMLInputElement).value).toBe("Typed inline");
    expect(screen.getByDisplayValue("Subtask")).toBeTruthy();
    expect(screen.getByLabelText(en.tickets.parent)).toBeTruthy();
  });
});

describe("templates and options", () => {
  it("applies a project's default template when the type matches", async () => {
    optionsAction.mockResolvedValue({
      ok: true,
      data: {
        ...defaultOptions,
        templates: [{ id: "tpl-1", name: "Bug report", typeKey: "task", title: "Bug: ", isDefault: true }],
      },
    });
    renderDialog();
    // Summary starts empty, then the default template for "task" prefills its title.
    await act(async () => {
      await Promise.resolve();
    });
    expect((summary() as HTMLInputElement).value).toBe("Bug: ");
  });

  it("surfaces an options-load failure with a toast without hiding the form", async () => {
    optionsAction.mockResolvedValue({ ok: false, error: { code: "upstream", message: "Options unavailable" } });
    renderDialog();
    await act(async () => {
      await Promise.resolve();
    });
    expect(toastError).toHaveBeenCalledWith("Options unavailable");
    expect(summary()).toBeTruthy();
  });
});
