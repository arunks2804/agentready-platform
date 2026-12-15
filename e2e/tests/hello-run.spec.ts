import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// Test users are local Keycloak users; the password is read from the Keychain by `make e2e`.
const password = process.env.E2E_PASSWORD ?? "";
const prd = readFileSync(new URL("../fixtures/sample-prd.md", import.meta.url), "utf8");

async function login(page: Page, user: string) {
  await page.goto("/");
  await page.getByLabel(/username/i).fill(user);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByRole("heading", { name: "Runs" })).toBeVisible();
}

test.beforeAll(() => {
  if (!password) throw new Error("Set E2E_PASSWORD (make e2e reads it from the Keychain).");
});

test("hello run: PRD review by a real model, approved in the inbox", async ({ page }) => {
  await login(page, "priya");
  const title = `E2E payouts ${Date.now()}`;

  await page.getByRole("link", { name: "+ New run from PRD" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("PRD (Markdown)").fill(prd);
  await page.getByRole("button", { name: "Start run" }).click();

  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("list", { name: "Pipeline stages" }).getByRole("button")).toHaveCount(13);

  // Stage 1 finishes when the model's review is in.
  await expect(page.getByRole("heading", { name: "Questions" })).toBeVisible({ timeout: 6 * 60_000 });
  await expect(page.getByText(/Not ready for design|Ready for design/)).toBeVisible();
  await expect(page.getByText(/model \S+ [0-9a-f]{12}/)).toBeVisible();
  const runUrl = page.url();

  await page.getByRole("link", { name: "Open the inbox" }).click();
  const card = page.getByRole("region", { name: `PRD review for ${title}` });
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(card).toBeHidden();

  await page.goto(runUrl);
  await expect(page.getByText("Completed").first()).toBeVisible({ timeout: 30_000 });
});

test("a viewer cannot start runs or approve", async ({ page }) => {
  await login(page, "val");
  await expect(page.getByRole("link", { name: "+ New run from PRD" })).toHaveCount(0);
  await page.goto("/inbox");
  await expect(page.getByRole("heading", { name: "Inbox" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
});

test("the API rejects requests without a token", async ({ request }) => {
  expect((await request.get("/api/v1/runs")).status()).toBe(401);
  expect((await request.get("/api/healthz")).status()).toBe(200);
});
