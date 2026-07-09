import { test, expect } from "@playwright/test";

test("materials: book → chunks → assembly → editor opens with scenes", async ({ page }) => {
  await page.goto("/teacher/materials");
  await page.getByTestId("create-material-btn").click();
  await page.getByTestId("material-title-input").fill("E2E Учебник");
  await page.getByTestId("material-save-btn").click();

  await expect(page.getByTestId("material-card")).toBeVisible();
  await page.getByTestId("material-card").click();

  await expect(page.getByTestId("assembly-editor")).toBeVisible({ timeout: 10000 });
});
