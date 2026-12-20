import { expect, request, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

async function createToken(page: Page, name: string, access: "Read-only" | "Read & write") {
  await page.goto("/settings");
  await page.getByRole("button", { name: "New token", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Access").selectOption({ label: access });
  await page.getByLabel("Expires after").selectOption({ label: "30 days" });
  await page.locator("#token-password").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Create token" }).click();
  const token = await page.getByLabel("New API token").inputValue();
  expect(token).toMatch(/^mwm_[A-Za-z0-9_-]{43}$/);
  await page.getByRole("button", { name: "Done" }).click();
  return token;
}

test("an API token reaches the data API, only as far as its access allows, until revoked", async ({
  page,
}, testInfo) => {
  const name = `e2e read ${Date.now()}`;
  const token = await createToken(page, name, "Read-only");

  // An explicitly empty storageState: request.newContext otherwise inherits
  // the project's logged-in cookie, and the session would get in instead of
  // the token.
  const api = await request.newContext({
    baseURL: testInfo.project.use.baseURL,
    storageState: { cookies: [], origins: [] },
  });
  const auth = { Authorization: `Bearer ${token}` };
  expect((await api.get("/api/models")).status()).toBe(401);

  expect((await api.get("/api/models", { headers: auth })).status()).toBe(200);
  expect(
    (
      await api.post("/api/manufacturers", { headers: auth, data: { name: "x", slug: "x" } })
    ).status(),
  ).toBe(403);
  expect((await api.get("/api/settings", { headers: auth })).status()).toBe(401);
  expect((await api.get("/api/backup", { headers: auth })).status()).toBe(401);
  expect((await api.get("/api/models")).status()).toBe(401);

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `Revoke token ${name}` }).click();
  await expect(page.getByRole("button", { name: `Revoke token ${name}` })).toHaveCount(0);

  expect((await api.get("/api/models", { headers: auth })).status()).toBe(401);
  await api.dispose();
});

test("a read & write token can change data", async ({ page }, testInfo) => {
  const name = `e2e write ${Date.now()}`;
  const token = await createToken(page, name, "Read & write");

  const api = await request.newContext({
    baseURL: testInfo.project.use.baseURL,
    storageState: { cookies: [], origins: [] },
  });
  const slug = `e2e-token-${Date.now()}`;
  const res = await api.post("/api/manufacturers", {
    headers: { Authorization: `Bearer ${token}` },
    data: { name: `Token Test ${slug}`, slug },
  });
  expect(res.status()).toBe(201);
  await api.dispose();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `Revoke token ${name}` }).click();
  await expect(page.getByRole("button", { name: `Revoke token ${name}` })).toHaveCount(0);
});

test("the running app serves its OpenAPI spec to a token, and answers per the spec", async ({
  page,
}, testInfo) => {
  const name = `e2e spec ${Date.now()}`;
  const token = await createToken(page, name, "Read-only");

  const api = await request.newContext({
    baseURL: testInfo.project.use.baseURL,
    storageState: { cookies: [], origins: [] },
  });
  const auth = { Authorization: `Bearer ${token}` };
  expect((await api.get("/api/openapi.json")).status()).toBe(401);

  const res = await api.get("/api/openapi.json", { headers: auth });
  expect(res.status()).toBe(200);
  const spec = await res.json();
  expect(spec.openapi).toBe("3.1.0");
  expect(spec.paths["/api/models/{id}"]).toBeDefined();
  // Login-only routes stay out of the public spec.
  expect(Object.keys(spec.paths).filter((p) => /\/api\/(auth|backup|settings)/.test(p))).toEqual(
    [],
  );

  // Through the real server: a bad query is a 400, not an empty list.
  const bad = await api.get("/api/models?manufacturerId=abc", { headers: auth });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).error).toBe("validation_error");
  await api.dispose();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `Revoke token ${name}` }).click();
  await expect(page.getByRole("button", { name: `Revoke token ${name}` })).toHaveCount(0);
});
