import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// French strings read from the message file at load time (the e2e runs from the repo root).
const fr = JSON.parse(readFileSync(resolve(process.cwd(), "server-admin/src/i18n/messages/fr.json"), "utf8")) as {
  auth: { login: { heading: string } };
  validation: { identifierRequired: string; passwordRequired: string };
};

// Smoke tests: no database, no real secrets. They prove the production build boots and the public
// surface and the auth redirects (server-admin/src/proxy.ts) behave. Deeper flows need a test database (see docs/adr).

test("landing page renders", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("Organize a trip without a session links to /login with next=/?new=1", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "tt_consent", value: "1.denied", url: baseURL! }]);
  await page.goto("/");
  const link = page.locator('a[data-track="home-organize"]');
  const href = await link.getAttribute("href");
  expect(new URL(href!, "http://x").searchParams.get("next")).toBe("/?new=1");
  await link.click();
  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get("next")).toBe("/?new=1");
});

test("Join a trip without a session links to /login with next=/#trips; the navbar has no Trips or Dashboard", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "tt_consent", value: "1.denied", url: baseURL! }]);
  await page.goto("/");
  await expect(page.locator("header nav a")).toHaveText(["Home", "About", "Contact"]);
  await page.locator('a[data-track="home-join"]').click();
  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get("next")).toBe("/#trips");
});

test("/?new=1 without a session opens no create form", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "tt_consent", value: "1.denied", url: baseURL! }]);
  const res = await page.goto("/?new=1");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Trip details" })).toHaveCount(0);
});

test("login page renders the form", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByLabel("Username or email")).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
});

test("the eye button on the login form shows and hides the password", async ({ page }) => {
  await page.goto("/login");
  const input = page.getByLabel("Password", { exact: true });
  await expect(input).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(input).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(input).toHaveAttribute("type", "password");
});

test("signup has a Confirm password field", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByLabel("Confirm password", { exact: true })).toBeVisible();
});

test("POST /api/profile/password with a foreign Origin is refused with 403", async ({ request }) => {
  const res = await request.post("/api/profile/password", {
    headers: { origin: "https://evil.example" },
    data: { currentPassword: "x", newPassword: "New-Pass-456", confirmPassword: "New-Pass-456" },
  });
  expect(res.status()).toBe(403);
});

test("POST /api/auth/change-password stays disabled (404)", async ({ request }) => {
  const res = await request.post("/api/auth/change-password", {
    data: { currentPassword: "x", newPassword: "New-Pass-456" },
  });
  expect(res.status()).toBe(404);
});

test("login offers a Forgot password? link to /forgot-password", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
});

test("/forgot-password renders the email form", async ({ page }) => {
  const res = await page.goto("/forgot-password");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: /forgot.*password/i })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("/reset-password without a token shows the invalid-link view, with a way back (no API call)", async ({ page }) => {
  const res = await page.goto("/reset-password");
  expect(res?.status()).toBe(200);
  await expect(page.getByText("This link is invalid or has expired")).toBeVisible();
  await expect(page.getByRole("link", { name: /forgot-password|request a new link|forgot/i })).toHaveAttribute(
    "href",
    "/forgot-password",
  );
});

test("/reset-password with a malformed token shows the invalid-link view", async ({ page }) => {
  await page.goto("/reset-password?token=not-a-real-token");
  await expect(page.getByText("This link is invalid or has expired")).toBeVisible();
});

test("POST /api/password/forgot with a foreign Origin is refused with 403", async ({ request }) => {
  const res = await request.post("/api/password/forgot", {
    headers: { origin: "https://evil.example" },
    data: { email: "someone@example.test" },
  });
  expect(res.status()).toBe(403);
});

test("POST /api/password/reset with a foreign Origin is refused with 403", async ({ request }) => {
  const res = await request.post("/api/password/reset", {
    headers: { origin: "https://evil.example" },
    data: { token: "A".repeat(43), newPassword: "New-Pass-456", confirmPassword: "New-Pass-456" },
  });
  expect(res.status()).toBe(403);
});

test("POST /api/auth/request-password-reset stays closed (404)", async ({ request }) => {
  const res = await request.post("/api/auth/request-password-reset", { data: { email: "someone@example.test" } });
  expect(res.status()).toBe(404);
});

test("signup page renders", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: "Create an account" })).toBeVisible();
});

for (const path of [
  "/admin",
  "/organizer",
  "/joiner/settings",
  "/admin/statistics",
  "/admin/analytics",
  "/admin/trips",
  "/admin/activity",
  "/admin/account-history",
  "/admin/audit-log",
]) {
  test(`${path} without a session redirects to /login with a return path`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe(path);
  });
}

test("/feed no longer exists: 404, no redirect to login", async ({ page }) => {
  const res = await page.goto("/feed");
  expect(res?.status()).toBe(404);
  expect(new URL(page.url()).pathname).toBe("/feed");
});

test("/trips/not-a-uuid is a real 404 (a malformed id is rejected before any DB access)", async ({ page }) => {
  const res = await page.goto("/trips/not-a-uuid");
  expect(res?.status()).toBe(404);
  expect(new URL(page.url()).pathname).toBe("/trips/not-a-uuid");
});

test("/organizers/bad!id is a real 404 (a malformed id is rejected before any DB access)", async ({ page }) => {
  const res = await page.goto("/organizers/bad!id");
  expect(res?.status()).toBe(404);
});

test("landing shows the trips section between the hero and About (error state without a DB)", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  const section = page.locator("section#trips");
  await expect(section).toBeVisible();
  await expect(section.getByRole("heading").first()).toBeVisible();
});

test("the About menu link brings the About heading into view", async ({ page, context, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the menu links are hidden below the md breakpoint");
  // The consent banner is a bottom bar; a stored choice keeps it out of the way.
  await context.addCookies([{ name: "tt_consent", value: "1.denied", url: baseURL! }]);
  await page.goto("/");
  await page.getByRole("navigation").getByRole("link", { name: "About", exact: true }).click();
  await expect(page.getByRole("heading", { name: "About ShareTrip" })).toBeInViewport();
});

test("/api/health is proxied to server-app and returns ok JSON", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/json");
  expect(await res.json()).toMatchObject({ status: "ok" });
});

test("pages and API responses carry the security headers", async ({ request }) => {
  // /api/* is proxied from server-app, which sets its own (smaller) set.
  for (const path of ["/", "/reset-password", "/api/health"]) {
    const h = (await request.get(path)).headers();
    expect(h["x-frame-options"], path).toBe("DENY");
    expect(h["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(h["x-content-type-options"], path).toBe("nosniff");
  }
  expect((await request.get("/")).headers()["permissions-policy"]).toContain("camera=()");
  expect((await request.get("/")).headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect((await request.get("/reset-password")).headers()["referrer-policy"]).toBe("no-referrer");
});

test("unknown route returns 404", async ({ page }) => {
  const res = await page.goto("/this-page-does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("/privacy renders and shows the cookie banner with Accept and Reject", async ({ page }) => {
  const res = await page.goto("/privacy");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: /privacy/i })).toBeVisible();
  await expect(page.getByRole("button", { name: "Accept", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reject", exact: true })).toBeVisible();
});

test("clicking Reject hides the banner and stores tt_consent=1.denied", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Reject", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reject", exact: true })).toBeHidden();
  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === "tt_consent")?.value).toBe("1.denied");
  expect(cookies.some((c) => c.name === "tt_vid" || c.name === "tt_sid")).toBe(false);
});

test("the footer offers a Privacy link and a Cookie settings button", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  await expect(footer.getByRole("button", { name: "Cookie settings" })).toBeVisible();
});

test("the footer links to /open-source, which lists libraries without versions", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Open source" })).toHaveAttribute(
    "href",
    "/open-source",
  );
  const res = await page.goto("/open-source");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Open source" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Next.js" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(/\bv?\d+\.\d+\.\d+\b/);
});

test("picking DE in the footer switcher sets NEXT_LOCALE=de and html[lang=de] on the same URL", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "tt_consent", value: "1.denied", url: baseURL! }]);
  await page.goto("/privacy");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const footer = page.getByRole("contentinfo");
  await footer.getByRole("button", { name: /EN/ }).click();
  await page.getByRole("menuitemradio", { name: /Deutsch/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  expect(new URL(page.url()).pathname).toBe("/privacy");
  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === "NEXT_LOCALE")?.value).toBe("de");
});

test.describe("browser language ro-RO", () => {
  test.use({ locale: "ro-RO" });
  test("first visit follows Accept-Language without writing NEXT_LOCALE", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "tt_consent", value: "1.denied", url: baseURL! }]);
    await page.goto("/privacy");
    await expect(page.locator("html")).toHaveAttribute("lang", "ro");
    expect((await context.cookies()).some((c) => c.name === "NEXT_LOCALE")).toBe(false);
  });
});

test.describe("browser language fr-FR on the auth pages", () => {
  test.use({ locale: "fr-FR" });

  test("/login is French: html[lang=fr] and the heading is not 'Welcome back'", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "tt_consent", value: "1.denied", url: baseURL! }]);
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveText(fr.auth.login.heading);
    await expect(heading).not.toHaveText("Welcome back");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toHaveCount(0);
  });

  test("submitting the empty login form shows a validation message that is not English (client-side only)", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "tt_consent", value: "1.denied", url: baseURL! }]);
    await page.goto("/login");
    await page.locator("form button[type=submit]").click();
    await expect(page.locator("#identifier")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#password")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("form")).toContainText(fr.validation.identifierRequired);
    await expect(page.locator("form")).toContainText(fr.validation.passwordRequired);
    await expect(page.locator("form")).not.toContainText("Username or email is required");
    await expect(page.locator("form")).not.toContainText("Password is required");
  });
});

test("Accept, then Cookie settings with Analytics off and Save leaves no tt_vid or tt_sid cookie", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Accept", exact: true }).click();
  await page.getByRole("contentinfo").getByRole("button", { name: "Cookie settings" }).click();
  await page.getByRole("switch", { name: "Analytics" }).uncheck();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await context.cookies()).find((c) => c.name === "tt_consent")?.value).toBe("1.denied");
  const cookies = await context.cookies();
  expect(cookies.some((c) => c.name === "tt_vid" || c.name === "tt_sid")).toBe(false);
});
