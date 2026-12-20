import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// Test users are local Keycloak users; the password is read from the Keychain by `make e2e`.
// These tests use real models (and, for the idea run, real web search), so they are slow.
const password = process.env.E2E_PASSWORD ?? "";
const prd = readFileSync(new URL("../fixtures/sample-prd.md", import.meta.url), "utf8");
const AGENT = 6 * 60_000;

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

test("PRD run: readiness, review, answer a question for v2, approve", async ({ page }) => {
  test.setTimeout(20 * 60_000);
  await login(page, "priya");
  const title = `E2E payouts ${Date.now()}`;

  await page.getByRole("link", { name: "+ New run" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel(/A PRD/).check();
  await page.getByLabel("PRD (Markdown)").fill(prd);
  await page.getByRole("button", { name: "Start run" }).click();

  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("list", { name: "Pipeline stages" }).getByRole("button")).toHaveCount(14);

  // The readiness check ran before the reviewer, and the review is in.
  await expect(page.getByRole("heading", { name: "Questions" })).toBeVisible({ timeout: AGENT });
  await page.getByRole("tab", { name: /Readiness/ }).click();
  await expect(page.getByText("A PRD to review")).toBeVisible();
  await page.getByRole("tab", { name: "Output" }).click();

  // Answer the first question: the PRD Writer makes v2 and the reviewer reviews it again.
  const first = page.getByLabel(/^Answer: /).first();
  await first.fill("CSV only. Weekly active merchants on the page: target 40% within 60 days.");
  await page.getByRole("button", { name: /Send 1 answer/ }).click();
  await expect(page.getByRole("button", { name: "Approve v2" })).toBeVisible({ timeout: AGENT });
  await page.getByRole("tab", { name: /Versions/ }).click();
  await expect(page.getByLabel("Differences")).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Approve v2" }).click();
  await expect(page.getByText("Completed").first()).toBeVisible({ timeout: 60_000 });
});

test("idea run on autopilot: MRD with sources, drafted PRD, reviewed", async ({ page }) => {
  test.setTimeout(25 * 60_000);
  await login(page, "priya");
  const title = `E2E receipts ${Date.now()}`;
  await page.getByRole("link", { name: "+ New run" }).click();
  await page.getByLabel("Title").fill(title);
  await page
    .getByLabel("The idea")
    .fill("Online merchants on Nova can't send customers a receipt for a card payment, so support staff re-send receipts by hand.");
  await page.getByLabel(/Autopilot/).check();
  await page.getByRole("button", { name: "Start run" }).click();

  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  // Autopilot runs both stages without stopping, unless the readiness check needs input.
  await expect(page.getByText(/Completed|Needs input/).first()).toBeVisible({ timeout: 2 * AGENT });
  await page.getByRole("button", { name: /Stage 0, MRD/ }).click();
  await expect(page.getByText("Drafted PRD", { exact: false })).toBeVisible();
});

test("a viewer cannot start runs or approve", async ({ page }) => {
  await login(page, "val");
  await expect(page.getByRole("link", { name: "+ New run" })).toHaveCount(0);
  await page.goto("/inbox");
  await expect(page.getByRole("heading", { name: "Inbox" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
});

test("the API rejects requests without a token", async ({ request }) => {
  expect((await request.get("/api/v1/runs")).status()).toBe(401);
  expect((await request.get("/api/healthz")).status()).toBe(200);
});
