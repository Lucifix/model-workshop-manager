import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

// Preferences save as soon as they change, with no Save button to wait on —
// wait for the request itself to confirm the change round-tripped.
async function savedAfter(page: Page, change: () => Promise<unknown>) {
  const saved = page.waitForResponse(
    (res) => res.url().endsWith("/api/settings") && res.request().method() === "PUT" && res.ok(),
  );
  await change();
  await saved;
}

test("can change the display currency and have it persist across reloads", async ({ page }) => {
  await page.getByRole("link", { name: "Settings", exact: true }).click();

  // Labelled, because Settings has more than one dropdown (the API token form).
  const select = page.getByLabel("Display currency");
  const original = await select.inputValue();
  const next = original === "EUR" ? "GBP" : "EUR";

  await savedAfter(page, () => select.selectOption(next));

  await page.reload();
  await expect(page.getByLabel("Display currency")).toHaveValue(next);

  // Restore the original value so other tests relying on currency formatting
  // aren't affected.
  await savedAfter(page, () => page.getByLabel("Display currency").selectOption(original));
});

test("can toggle barcode lookup and have it persist across reloads", async ({ page }) => {
  await page.getByRole("link", { name: "Settings", exact: true }).click();

  const toggle = page.getByRole("switch", { name: "Barcode lookup" });
  const original = (await toggle.getAttribute("aria-checked")) === "true";

  await savedAfter(page, () => toggle.click());
  await expect(toggle).toHaveAttribute("aria-checked", String(!original));

  await page.reload();
  await expect(page.getByRole("switch", { name: "Barcode lookup" })).toHaveAttribute(
    "aria-checked",
    String(!original),
  );

  // Restore the original value so other tests relying on this provider
  // being off (or on) aren't affected.
  await savedAfter(page, () => page.getByRole("switch", { name: "Barcode lookup" }).click());
});
