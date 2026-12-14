// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { useActionFeedback } from "@/lib/client/use-action-feedback";
import en from "@/messages/en.json";

const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  }),
  Toaster: () => null,
}));

type Props = {
  action: () => Promise<ActionResult<{ name: string }>>;
  onSuccess?: (name: string) => void;
};

function Harness({ action, onSuccess }: Props) {
  const { pending, run } = useActionFeedback();
  const [value, setValue] = React.useState("typed text");
  const [fieldError, setFieldError] = React.useState<string | null>(null);

  const submit = () =>
    run(action, {
      success: "Saved!",
      fieldIds: { name: "f-name" },
      onSuccess: (data) => {
        setValue("");
        setFieldError(null);
        onSuccess?.(data.name);
      },
      onError: (error) => setFieldError(error.fields?.name ?? null),
    });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label htmlFor="f-name">Name</label>
      <input
        id="f-name"
        value={value}
        disabled={pending}
        aria-invalid={fieldError ? true : undefined}
        onChange={(event) => setValue(event.target.value)}
      />
      {fieldError ? (
        <span role="alert" className="text-destructive text-xs">
          {fieldError}
        </span>
      ) : null}
      <button type="submit" disabled={pending} aria-busy={pending || undefined}>
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

function renderHarness(action: Props["action"], onSuccess?: Props["onSuccess"]) {
  render(
    <NextIntlClientProvider locale="en" messages={{ errors: en.errors }}>
      <Harness action={action} onSuccess={onSuccess} />
    </NextIntlClientProvider>,
  );
  return screen.getByLabelText("Name") as HTMLInputElement;
}

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  toastSuccess.mockClear();
  toastError.mockClear();
});
afterEach(() => cleanup());

describe("useActionFeedback callbacks", () => {
  it("does not report a throwing onSuccess as a failed action", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const action = vi.fn(async () => ({ ok: true, data: { name: "Ada" } }) as ActionResult<{ name: string }>);
    const input = renderHarness(action, () => {
      throw new Error("ui bug");
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    await act(async () => {});
    expect(toastError).not.toHaveBeenCalled();
    expect(toastSuccess).toHaveBeenCalledWith("Saved!");
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("refuses a re-entrant call without a misleading error toast", async () => {
    const pending = deferred<ActionResult<{ name: string }>>();
    const action = vi.fn(() => pending.promise);
    const input = renderHarness(action);
    const form = input.closest("form") as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(action).toHaveBeenCalledTimes(1);
    expect(toastError).not.toHaveBeenCalled();
    await act(async () => {
      pending.resolve({ ok: true, data: { name: "Ada" } });
    });
  });
});

describe("useActionFeedback", () => {
  it("shows pending, blocks a second submit, then confirms success and calls onSuccess", async () => {
    const pending = deferred<ActionResult<{ name: string }>>();
    const action = vi.fn(() => pending.promise);
    const onSuccess = vi.fn();
    const input = renderHarness(action, onSuccess);
    const button = screen.getByRole("button", { name: "Save" });

    fireEvent.click(button);
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(input.disabled).toBe(true);

    fireEvent.click(button);
    fireEvent.submit(button.closest("form") as HTMLFormElement);
    expect(action).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve({ ok: true, data: { name: "Ada" } });
    });
    expect(toastSuccess).toHaveBeenCalledWith("Saved!");
    expect(onSuccess).toHaveBeenCalledWith("Ada");
    expect(input.value).toBe("");
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows the server error and field error, focuses the field, and keeps the typed input", async () => {
    const action = vi.fn(
      async (): Promise<ActionResult<{ name: string }>> => ({
        ok: false,
        error: { code: "validation", message: "Check the form", fields: { name: "Name is taken" } },
      }),
    );
    const input = renderHarness(action);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });

    expect(toastError).toHaveBeenCalledWith("Check the form");
    expect(screen.getByRole("alert").textContent).toContain("Name is taken");
    expect(input.value).toBe("typed text");
    await vi.waitFor(() => expect(document.activeElement).toBe(input));
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("turns a thrown/network failure into the generic translated error toast", async () => {
    const action = vi.fn(async (): Promise<ActionResult<{ name: string }>> => {
      throw new Error("network down");
    });
    const input = renderHarness(action);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });

    expect(toastError).toHaveBeenCalledWith(en.errors.unexpected);
    expect(input.value).toBe("typed text");
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
