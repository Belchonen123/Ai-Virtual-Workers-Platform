import { test, expect } from "@playwright/test";

test.describe("CRM (Actualizer dashboard)", () => {
  test("CRM hub loads with real Convex-driven shell and deep links", async ({
    page,
  }) => {
    await page.goto("/dashboard/crm");
    await expect(
      page.getByRole("heading", { name: /^CRM$/i }),
    ).toBeVisible({ timeout: 30_000 });

    await expect(
      page.getByRole("link", { name: /Manage contacts/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Manage customers/i }),
    ).toBeVisible();

    // Summary cards (counts may be zero; structure proves page is live)
    await expect(
      page.getByRole("heading", { name: /Captured data feed/i }),
    ).toBeVisible();
  });

  test("Contacts: keyboard new-contact flow persists to Convex (detail route)", async ({
    page,
  }) => {
    await page.goto("/dashboard/contacts");
    await expect(
      page.getByRole("heading", { name: /^Contacts$/i }),
    ).toBeVisible({ timeout: 30_000 });

    await page.locator("main").click();
    await page.keyboard.press("n");
    await page.keyboard.press("c");

    const dialog = page.getByRole("dialog", { name: /new contact/i });
    await expect(dialog).toBeVisible({ timeout: 10_000 });

    const suffix = Date.now();
    const displayName = `Playwright E2E ${suffix}`;
    const email = `pw-e2e-${suffix}@example.com`;
    const phoneDigits = String(2000000000 + (suffix % 799999999)); // synthetic +1 line, avoids colliding with real CRM data
    const phone = `+1${phoneDigits}`;

    await dialog.getByPlaceholder("Jane Doe").fill(displayName);
    await dialog.locator('input[type="email"]').fill(email);
    await dialog.locator('input[type="tel"]').fill(phone);

    await dialog.getByRole("button", { name: /create contact/i }).click();

    await expect(page).toHaveURL(/\/dashboard\/contacts\/[^/]+$/i, {
      timeout: 20_000,
    });

    await expect(page.getByText(displayName).first()).toBeVisible({
      timeout: 15_000,
    });
  });
});
