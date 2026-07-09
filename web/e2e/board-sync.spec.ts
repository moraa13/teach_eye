import { test, expect } from "@playwright/test";

test("board sync: teacher draws → student sees stroke", async ({
  teacherPage,
  studentPage,
}) => {
  await teacherPage.getByTestId("board-tool-pen").click();
  await teacherPage.getByTestId("board-canvas").click({ position: { x: 100, y: 100 } });
  await teacherPage.getByTestId("board-canvas").click({ position: { x: 200, y: 200 } });

  await expect(studentPage.getByTestId("board-stroke")).toHaveCount(1, { timeout: 10000 });
});
