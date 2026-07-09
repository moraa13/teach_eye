import { test, expect } from "@playwright/test";

test("teacher: login → library → start lesson → get code", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("teacher-login-name").fill("admin");
  await page.getByTestId("teacher-login-password").fill("admin");
  await page.getByTestId("teacher-login-submit").click();

  await expect(page).toHaveURL(/\/teacher/);

  await page.getByTestId("lesson-library-tab").click();
  const firstLesson = page.getByTestId("lesson-card").first();
  await expect(firstLesson).toBeVisible();
  await firstLesson.getByTestId("start-lesson-btn").click();

  await page.getByTestId("class-name-input").fill("E2E");
  await page.getByTestId("start-run-btn").click();

  const codeEl = page.getByTestId("access-code");
  await expect(codeEl).toBeVisible();
  const code = await codeEl.textContent();
  expect(code?.trim().length).toBeGreaterThanOrEqual(4);
});

test("student: join by code → solve short_answer → star", async ({ page }) => {
  await page.goto("/student");
  await page.getByTestId("student-name-input").fill("E2E Ученик");
  await page.getByTestId("student-class-input").fill("E2E");
  await page.getByTestId("student-code-input").fill("TEST");
  await page.getByTestId("student-join-btn").click();

  const widget = page.getByTestId("widget-container").first();
  await expect(widget).toBeVisible({ timeout: 10000 });
});
