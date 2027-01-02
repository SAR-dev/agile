// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";

const actions = vi.hoisted(() => ({
  updateProfileAction: vi.fn(),
  updateProfileDetailsAction: vi.fn(),
  updateLocaleAction: vi.fn(),
  updateProjectLandingAction: vi.fn(),
  confirmAvatarUploadAction: vi.fn(),
  removeAvatarAction: vi.fn(),
  requestAvatarUploadAction: vi.fn(),
}));
vi.mock("@/app/actions/preferences", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/auth/avatar-uploader", () => ({ AvatarUploader: () => null }));
// A native select stands in for the Radix one, which jsdom cannot drive.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: React.ReactNode }) => (
    <select value={value} onChange={(event) => onValueChange(event.target.value)}>
      {children}
    </select>
  ),
  SelectContent: ({ children }: { children: React.ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
  SelectTrigger: () => null,
  SelectValue: () => null,
}));

import { ProfileForm } from "@/app/account/profile/profile-form";

function form(initialTimezone = "UTC") {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <ProfileForm
        user={{ id: "u1", name: "Demo Owner", email: "owner@example.test" }}
        initialTimezone={initialTimezone}
        initialLocale="en"
        initialTheme="light"
        initialProjectLanding="overview"
        initialAvatarSrc={null}
        initialDetails={{ jobTitle: "", bio: "", team: "", location: "", skills: [], links: [] }}
      />
    </NextIntlClientProvider>
  );
}

const renderForm = () => render(form());

const save = () => fireEvent.click(screen.getByRole("button", { name: en.account.saveDetails }));
const choose = (value: string) =>
  fireEvent.change(screen.getByRole("option", { name: value }).closest("select") as HTMLSelectElement, {
    target: { value: (screen.getByRole("option", { name: value }) as HTMLOptionElement).value },
  });

beforeEach(() => {
  vi.clearAllMocks();
  actions.updateProfileAction.mockResolvedValue({ ok: true, data: { name: "Demo Owner", timezone: "UTC" } });
  for (const action of [actions.updateProfileDetailsAction, actions.updateLocaleAction, actions.updateProjectLandingAction]) {
    action.mockResolvedValue({ ok: true, data: null });
  }
});
afterEach(() => cleanup());

describe("ProfileForm", () => {
  it("saves nothing until Save details is clicked", async () => {
    renderForm();
    choose(en.common.languages.ja);
    choose(en.account.landingBoard);
    fireEvent.change(screen.getByLabelText(en.account.team), { target: { value: "Platform" } });
    for (const action of Object.values(actions)) expect(action).not.toHaveBeenCalled();

    save();
    await waitFor(() => expect(actions.updateLocaleAction).toHaveBeenCalledWith({ locale: "ja" }));
    expect(actions.updateProjectLandingAction).toHaveBeenCalledWith({ landing: "board" });
    expect(actions.updateProfileDetailsAction).toHaveBeenCalledWith(expect.objectContaining({ team: "Platform" }));
  });

  it("leaves unchanged preferences alone", async () => {
    renderForm();
    save();
    await waitFor(() => expect(actions.updateProfileDetailsAction).toHaveBeenCalled());
    expect(actions.updateLocaleAction).not.toHaveBeenCalled();
    expect(actions.updateProjectLandingAction).not.toHaveBeenCalled();
  });

  it("writes nothing when a link is not a web address", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText(en.account.links), { target: { value: "javascript:alert(1)" } });
    save();
    for (const action of Object.values(actions)) expect(action).not.toHaveBeenCalled();
  });
});

describe("timezone picker", () => {
  const trigger = () => screen.getByRole("button", { name: en.account.timezone });
  const search = (value: string) => fireEvent.change(screen.getByPlaceholderText(en.account.timezoneSearch), { target: { value } });
  const found = () => screen.queryAllByRole("option").filter((option) => option.hasAttribute("cmdk-item"));

  it("searches by city with spaces, by offset and by newer spellings", () => {
    renderForm();
    fireEvent.click(trigger());
    search("new york");
    expect(found().map((item) => item.getAttribute("data-value"))).toEqual(["America/New_York"]);
    search("+09");
    expect(found().some((item) => item.textContent === "Asia/Tokyo (UTC+09:00)")).toBe(true);
    search("kolkata");
    expect(found()).toHaveLength(1);
    search("nowhere");
    expect(screen.getByText(en.account.timezoneEmpty)).toBeTruthy();
  });

  it("saves the chosen zone", async () => {
    renderForm();
    fireEvent.click(trigger());
    search("tokyo");
    fireEvent.click(screen.getByText("Asia/Tokyo (UTC+09:00)"));
    expect(trigger().textContent).toContain("Asia/Tokyo");
    save();
    await waitFor(() => expect(actions.updateProfileAction).toHaveBeenCalledWith({ name: "Demo Owner", timezone: "Asia/Tokyo" }));
  });

  it("takes over a zone saved elsewhere while the form is open", async () => {
    const view = renderForm();
    view.rerender(form("Asia/Tokyo"));
    save();
    await waitFor(() => expect(actions.updateProfileAction).toHaveBeenCalledWith({ name: "Demo Owner", timezone: "Asia/Tokyo" }));
  });
});
