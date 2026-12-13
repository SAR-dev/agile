import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "./helpers";

// The suite runs with no OIDC_* env configured, so SSO surfaces stay hidden;
// enabling a provider is an operator action covered by tests/auth/oidc.test.ts.
test("no SSO entry point is offered on the login page when OIDC is unconfigured", async ({ page }) => {
  await gotoReady(page, "/login");
  await expect(page.getByRole("link", { name: "Sign in with your organisation account" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("no SSO panel is shown on the security page when OIDC is unconfigured", async ({ context, page, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
  await gotoReady(page, "/account/security");
  await expect(page.getByText("Single sign-on")).toHaveCount(0);
});
