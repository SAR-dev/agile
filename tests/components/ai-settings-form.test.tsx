// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiSettingsForm } from "@/components/settings/ai-settings-form";
import type { AiSettingsView } from "@/lib/ai/settings-service";
import en from "@/messages/en.json";

const spies = vi.hoisted(() => ({
  save: vi.fn(),
  toggle: vi.fn(),
  remove: vi.fn(),
  test: vi.fn(),
}));

vi.mock("@/app/actions/ai", () => ({
  saveAiSettingsAction: (input: unknown) => spies.save(input),
  setAiEnabledAction: (input: unknown) => spies.toggle(input),
  removeAiSettingsAction: (input: unknown) => spies.remove(input),
  testAiConnectionAction: (input: unknown) => spies.test(input),
}));

const EMPTY: AiSettingsView = {
  baseUrl: null,
  model: null,
  enabled: false,
  supportsImages: false,
  allowPdfUploads: false,
  hasApiKey: false,
  updatedAt: null,
  updatedByName: null,
};
const CONFIGURED: AiSettingsView = {
  baseUrl: "https://api.example.test/v1",
  model: "m1",
  enabled: true,
  supportsImages: false,
  allowPdfUploads: false,
  hasApiKey: true,
  updatedAt: "2026-12-25T00:00:00.000Z",
  updatedByName: "Owner",
};

function renderForm(initial: AiSettingsView = CONFIGURED, canManage = true) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AiSettingsForm slug="demo" initial={initial} canManage={canManage} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  for (const spy of Object.values(spies)) spy.mockReset();
  spies.save.mockResolvedValue({ ok: true, data: { ...CONFIGURED, model: "m2" } });
  spies.toggle.mockResolvedValue({ ok: true, data: { ...CONFIGURED, enabled: false } });
  spies.remove.mockResolvedValue({ ok: true, data: null });
  spies.test.mockResolvedValue({ ok: true, data: { status: 200 } });
});

afterEach(() => cleanup());

describe("AiSettingsForm", () => {
  it("validates required fields before calling save", async () => {
    renderForm(EMPTY);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter the base URL.")).toBeTruthy();
    expect(spies.save).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Base URL"), { target: { value: "https://api.example.test/v1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter the model name.")).toBeTruthy();
    expect(spies.save).not.toHaveBeenCalled();
  });

  it("saves through the action and shows the returning view", async () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "m2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(spies.save).toHaveBeenCalledWith({
        slug: "demo",
        baseUrl: "https://api.example.test/v1",
        model: "m2",
        apiKey: undefined,
        clearApiKey: undefined,
        expectedUpdatedAt: CONFIGURED.updatedAt,
      }),
    );
    await waitFor(() => expect((screen.getByLabelText("Model") as HTMLInputElement).value).toBe("m2"));
    expect(screen.getAllByText("Enabled").length).toBeGreaterThan(0);
  });

  it("surfaces field errors returned by the action", async () => {
    spies.save.mockResolvedValue({ ok: false, error: { fields: { baseUrl: "Bad URL" }, message: "x" } });
    renderForm();
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "m2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Bad URL")).toBeTruthy();
  });

  it("toggles enabled through the switch", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("switch", { name: "Enabled" }));
    await waitFor(() => expect(spies.toggle).toHaveBeenCalledWith({ slug: "demo", enabled: false }));
    expect(await screen.findByText("Disabled")).toBeTruthy();
  });

  it("tests the connection on demand", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    await waitFor(() => expect(spies.test).toHaveBeenCalledWith({ slug: "demo" }));
  });

  it("shows the test result beside the button", async () => {
    spies.test.mockResolvedValue({ ok: false, error: { message: "Could not reach the AI server." } });
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    expect(await screen.findByText("Could not reach the AI server.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "m2" } });
    expect(screen.getByRole("status").textContent).toBe("Save your changes to test the connection.");
  });

  it("removes the configuration only after confirmation", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Remove configuration" }));
    expect(await screen.findByText("Remove the AI configuration?")).toBeTruthy();
    expect(spies.remove).not.toHaveBeenCalled();

    const confirm = document.querySelector('[data-slot="alert-dialog-action"]') as HTMLElement;
    expect(confirm).toBeTruthy();
    fireEvent.click(confirm);
    await waitFor(() => expect(spies.remove).toHaveBeenCalledWith({ slug: "demo" }));
    await waitFor(() => expect((screen.getByLabelText("Base URL") as HTMLInputElement).value).toBe(""));
    expect((screen.getByRole("button", { name: "Test connection" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("explains where each input value comes from, including Workers AI snippets", () => {
    renderForm(EMPTY);
    expect(screen.getByText("Where to find these values")).toBeTruthy();
    expect(document.body.textContent).toContain("https://api.openai.com/v1");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Others" }));
    expect(document.body.textContent).toContain("Public servers need HTTPS");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Cloudflare Workers AI" }));
    expect(document.body.textContent).toContain("https://api.cloudflare.com/client/v4/accounts/YOUR_ACCOUNT_ID/ai/v1");
    expect(document.body.textContent).toContain("@cf/deepseek-ai/deepseek-v4.1-flash-1017");
    expect(document.body.textContent).toContain("/ai/run/MODEL");
    expect(screen.getByLabelText("Base URL").getAttribute("aria-describedby")).toBe("ai-base-url-hint");
    expect(screen.getByLabelText("Model").getAttribute("aria-describedby")).toBe("ai-model-hint");
    expect(screen.getByLabelText("API key").getAttribute("aria-describedby")).toBe("ai-api-key-help");
  });

  it("replaces the field hint with the validation error", async () => {
    renderForm(EMPTY);
    expect(screen.getByText(/It is added for you/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter the base URL.")).toBeTruthy();
    expect(screen.queryByText(/It is added for you/)).toBeNull();
    expect(screen.getByLabelText("Base URL").getAttribute("aria-describedby")).toBe("ai-base-url-error");
  });

  it("is read-only for members who cannot manage", () => {
    renderForm(CONFIGURED, false);
    expect((screen.getByLabelText("Base URL") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    expect((screen.getByRole("switch", { name: "Enabled" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
