import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("can start a new build with a new model and track its progress", async ({ page }) => {
  await page.getByRole("link", { name: "Builds", exact: true }).click();
  await page.getByRole("button", { name: "+ New Build" }).click();

  await page.getByRole("button", { name: "Can't find it? + Add a new model" }).click();
  const modelForm = page.locator("form");
  await modelForm.getByLabel("Manufacturer").fill("E2E Build Manufacturer");
  await modelForm.getByRole("option", { name: '+ Add "E2E Build Manufacturer"' }).click();
  await modelForm.getByPlaceholder("05239").fill("E2E-200");
  await modelForm.getByPlaceholder("Smit Houston").fill("E2E Build Kit");
  await modelForm.getByRole("button", { name: "Save model" }).click();

  await expect(page.getByText("Building")).toBeVisible();
  const buildForm = page.locator("form");
  await buildForm.getByPlaceholder("E2E Build Kit Build").fill("E2E Test Build");
  await buildForm.getByRole("button", { name: "Start build" }).click();

  await expect(page).toHaveURL(/\/projects\/\d+/);
  await expect(page.getByRole("heading", { name: "E2E Test Build" })).toBeVisible();

  // Move the status forward and confirm it sticks.
  const statusSelect = page.locator("select").first();
  await statusSelect.selectOption("In Progress");
  await expect(statusSelect).toHaveValue("In Progress");

  // Add a build log entry.
  await page.getByRole("button", { name: "Build Log" }).click();
  await page.getByRole("button", { name: "+ Add progress" }).click();
  await page.getByPlaceholder("What did you work on?").fill("E2E log entry");
  await page.getByRole("button", { name: "Add entry" }).click();
  await expect(page.getByRole("heading", { name: "E2E log entry" })).toBeVisible();

  await page.getByRole("link", { name: "Builds", exact: true }).click();
  await expect(page.getByRole("heading", { name: "E2E Test Build" })).toBeVisible();
});

test("can edit and delete a build log entry", async ({ page }) => {
  await page.getByRole("link", { name: "Builds", exact: true }).click();
  await page.getByRole("button", { name: "+ New Build" }).click();
  await page.getByRole("button", { name: "Can't find it? + Add a new model" }).click();

  const modelForm = page.locator("form");
  await modelForm.getByLabel("Manufacturer").fill("E2E Log Manufacturer");
  await modelForm.getByRole("option", { name: '+ Add "E2E Log Manufacturer"' }).click();
  await modelForm.getByPlaceholder("05239").fill("E2E-201");
  await modelForm.getByPlaceholder("Smit Houston").fill("E2E Log Kit");
  await modelForm.getByRole("button", { name: "Save model" }).click();

  const buildForm = page.locator("form");
  await buildForm.getByPlaceholder("E2E Log Kit Build").fill("E2E Log Build");
  await buildForm.getByRole("button", { name: "Start build" }).click();
  await expect(page).toHaveURL(/\/projects\/\d+/);

  await page.getByRole("button", { name: "Build Log" }).click();
  await page.getByRole("button", { name: "+ Add progress" }).click();
  await page.getByPlaceholder("What did you work on?").fill("Original log entry");
  await page.getByRole("button", { name: "Add entry" }).click();
  const entry = page.locator(".rounded-2xl").filter({ hasText: "Original log entry" });
  await expect(entry).toBeVisible();

  // Edit the entry in place.
  await entry.getByRole("button", { name: "Edit" }).click();
  const editForm = page.locator("form").filter({ hasText: "Save" });
  await editForm.getByPlaceholder("What did you work on?").fill("Edited log entry");
  await editForm.getByRole("button", { name: "Save" }).click();

  await expect(page.getByRole("heading", { name: "Edited log entry" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Original log entry" })).not.toBeVisible();

  // Delete the entry, confirming the native dialog.
  page.once("dialog", (dialog) => dialog.accept());
  const editedEntry = page.locator(".rounded-2xl").filter({ hasText: "Edited log entry" });
  await editedEntry.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Edited log entry" })).not.toBeVisible();
  await expect(page.getByText("No log entries yet.")).toBeVisible();
});

test("can delete a build, then its model", async ({ page }) => {
  await page.getByRole("link", { name: "Builds", exact: true }).click();
  await page.getByRole("button", { name: "+ New Build" }).click();
  await page.getByRole("button", { name: "Can't find it? + Add a new model" }).click();

  const modelForm = page.locator("form");
  await modelForm.getByLabel("Manufacturer").fill("E2E Delete Manufacturer");
  await modelForm.getByRole("option", { name: '+ Add "E2E Delete Manufacturer"' }).click();
  await modelForm.getByPlaceholder("05239").fill("E2E-202");
  await modelForm.getByPlaceholder("Smit Houston").fill("E2E Delete Kit");
  await modelForm.getByRole("button", { name: "Save model" }).click();

  const buildForm = page.locator("form");
  await buildForm.getByPlaceholder("E2E Delete Kit Build").fill("E2E Delete Build");
  await buildForm.getByRole("button", { name: "Start build" }).click();
  await expect(page).toHaveURL(/\/projects\/\d+/);

  // The model can't go while the build exists, and the page says why.
  await page.getByRole("button", { name: /Based on E2E Delete Kit/ }).click();
  await expect(page).toHaveURL(/\/models\/\d+/);
  const modelUrl = page.url();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete model" }).click();
  await expect(page.getByRole("alert")).toContainText("1 build");

  // Cancelling the confirmation keeps the build.
  await page.goBack();
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Delete build" }).click();
  await expect(page.getByRole("heading", { name: "E2E Delete Build" })).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete build" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("heading", { name: "E2E Delete Build" })).toBeHidden();

  await page.goto(modelUrl);
  // Starting a build marks the kit as owned by default, which also blocks deleting it.
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("Your collection")).toBeHidden();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete model" }).click();
  await expect(page).toHaveURL(/\/models$/);
  await expect(page.getByRole("heading", { name: "E2E Delete Kit" })).toBeHidden();
});
