// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoBanner } from "@/components/auth/demo-banner";
import { type DemoRoleOption, DemoRoles } from "@/components/auth/demo-roles";
import { SEED_EMAILS } from "@/db/seed-ids";
import { stashDemoCode, takeDemoCode } from "@/lib/client/demo-login-code";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const push = vi.fn();
const postJson = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/client/api", () => ({ postJson: (...args: unknown[]) => postJson(...args) }));

// Imported after the mocks so the forms pick them up.
const { LoginForm } = await import("@/app/login/login-form");
const { CodeForm } = await import("@/app/login/code/code-form");

const ROLES: readonly DemoRoleOption[] = [
  { role: "system-admin", email: SEED_EMAILS.admin },
  { role: "project-admin", email: SEED_EMAILS.owner },
  { role: "project-member", email: SEED_EMAILS.member },
];

const wrap = (ui: React.ReactElement) =>
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      {ui}
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  window.sessionStorage.clear();
  push.mockReset();
  postJson.mockReset();
});
afterEach(cleanup);

describe("demo message keys", () => {
  it("exist in both catalogs", () => {
    const keys = Object.keys(en.auth).filter((key) => key.startsWith("demo"));
    expect(keys.length).toBeGreaterThanOrEqual(10);
    for (const key of keys) expect(Object.keys(ja.auth)).toContain(key);
  });
});

describe("DemoBanner", () => {
  it("shows the badge text and the explanation in one strip", () => {
    const { container } = wrap(<DemoBanner />);
    expect(container.querySelectorAll('[data-slot="demo-banner"]')).toHaveLength(1);
    expect(screen.getByText(en.auth.demoBadge).getAttribute("data-slot")).toBe("demo-badge");
    expect(screen.getByText(en.auth.demoBadgeHint)).toBeTruthy();
  });
});

describe("DemoRoles", () => {
  it("lists the three roles and only reports the picked address", () => {
    const onSelect = vi.fn();
    wrap(<DemoRoles roles={ROLES} onSelect={onSelect} />);
    expect(screen.getAllByRole("button")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(en.auth.demoRoleProjectAdmin) }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(SEED_EMAILS.owner);
  });

  it("marks the role whose address is selected", () => {
    wrap(<DemoRoles roles={ROLES} selectedEmail={SEED_EMAILS.member.toUpperCase()} onSelect={() => {}} />);
    const pressed = screen.getAllByRole("button").filter((button) => button.getAttribute("aria-pressed") === "true");
    expect(pressed).toHaveLength(1);
    expect(pressed[0]?.textContent).toContain(en.auth.demoRoleProjectMember);
  });
});

describe("demo login code hand-off", () => {
  it("returns the code once, for the email it was issued to", () => {
    stashDemoCode(" Owner@Example.test ", "123456");
    expect(takeDemoCode(SEED_EMAILS.owner)).toBe("123456");
    expect(takeDemoCode(SEED_EMAILS.owner)).toBeNull();
  });

  it("ignores another email, and clears it anyway", () => {
    stashDemoCode(SEED_EMAILS.owner, "123456");
    expect(takeDemoCode(SEED_EMAILS.member)).toBeNull();
    expect(takeDemoCode(SEED_EMAILS.owner)).toBeNull();
  });

  it("refuses anything that is not six digits and survives bad storage", () => {
    stashDemoCode(SEED_EMAILS.owner, "12ab56");
    expect(takeDemoCode(SEED_EMAILS.owner)).toBeNull();
    window.sessionStorage.setItem("demo-login-code", "{not json");
    expect(takeDemoCode(SEED_EMAILS.owner)).toBeNull();
  });
});

describe("LoginForm in demo mode", () => {
  it("shows no role buttons without demoRoles", () => {
    wrap(<LoginForm />);
    expect(screen.queryByText(en.auth.demoRolesLabel)).toBeNull();
  });

  it("fills the email on pick, submits only on Continue, and stashes the returned code", async () => {
    postJson.mockResolvedValue({ ok: true, data: { message: "sent", demoCode: "654321" } });
    wrap(<LoginForm demoRoles={ROLES} />);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(en.auth.demoRoleSystemAdmin) }));
    expect((screen.getByLabelText(en.auth.email) as HTMLInputElement).value).toBe(SEED_EMAILS.admin);
    expect(postJson).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: en.auth.continue }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(postJson).toHaveBeenCalledWith("/api/auth/login-code", { email: SEED_EMAILS.admin });
    expect(String(push.mock.calls[0]?.[0])).toContain(`/login/code?email=${encodeURIComponent(SEED_EMAILS.admin)}`);
    expect(String(push.mock.calls[0]?.[0])).not.toContain("654321");
    expect(takeDemoCode(SEED_EMAILS.admin)).toBe("654321");
  });

  it("stores nothing when the response has no demo code", async () => {
    postJson.mockResolvedValue({ ok: true, data: { message: "sent" } });
    wrap(<LoginForm demoRoles={ROLES} />);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(en.auth.demoRoleProjectMember) }));
    fireEvent.click(screen.getByRole("button", { name: en.auth.continue }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(takeDemoCode(SEED_EMAILS.member)).toBeNull();
  });
});

describe("CodeForm in demo mode", () => {
  it("pre-fills the stored code, clears it, and signs in only when Sign in is pressed", async () => {
    stashDemoCode(SEED_EMAILS.owner, "246810");
    postJson.mockResolvedValue({ ok: true, data: { mfaRequired: false, homePath: "/w/demo" } });
    wrap(<CodeForm email={SEED_EMAILS.owner} demo />);

    const boxes = await screen.findAllByRole("textbox");
    await waitFor(() => expect(boxes.map((box) => (box as HTMLInputElement).value).join("")).toBe("246810"));
    expect(window.sessionStorage.getItem("demo-login-code")).toBeNull();
    expect(postJson).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: en.auth.signIn }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/w/demo"));
    expect(postJson).toHaveBeenCalledWith("/api/auth/verify-code", { email: SEED_EMAILS.owner, code: "246810" });
  });

  it("ignores a stored code when demo is off", () => {
    stashDemoCode(SEED_EMAILS.owner, "246810");
    wrap(<CodeForm email={SEED_EMAILS.owner} />);
    expect(screen.queryByRole("button", { name: en.auth.signIn })).toBeNull();
    expect(window.sessionStorage.getItem("demo-login-code")).not.toBeNull();
  });
});
