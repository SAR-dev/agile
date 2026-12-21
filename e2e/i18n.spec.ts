import { expect, test } from "playwright/test";
import { setUserLocale } from "./fixtures";
import { signIn } from "./helpers";

const OWNER = "owner@example.test";

// The UI locale is stored per user, so leaving it Japanese would flip every
// later spec that signs in as the same person.
test.afterEach(async () => {
  await setUserLocale(OWNER, null);
});

test("switching to Japanese on Account → Profile survives a reload and Settings → AI renders in Japanese", async ({
  context,
  page,
  baseURL,
}) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
  await page.goto("/account/profile");

  await page.getByRole("combobox", { name: "Language" }).click();
  await page.getByRole("option", { name: "日本語" }).click();
  // The language is part of the profile form: it saves with the same button.
  await page.getByRole("button", { name: "Save details" }).click();
  // The toast is rendered before the router refresh completes, so it may still be English.
  await expect(page.getByText(/Details saved|詳細を保存しました/)).toBeVisible();

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await expect(page.getByRole("heading", { name: "プロフィール", exact: true })).toBeVisible();

  await page.goto("/w/demo/settings/ai");
  await expect(page.getByText("OpenAI互換のAIサーバーを接続します")).toBeVisible();
  await expect(page.getByLabel("ベースURL")).toBeVisible();
});

test("the signed-out language toggle on the login page persists after a reload", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "日本語" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await expect(page.getByRole("heading", { name: "サインイン" })).toBeVisible();
});

for (const path of ["/", "/showcase"]) {
  test(`the top-nav language switcher works on ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.getByRole("banner").getByRole("button", { name: "日本語" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  });
}
