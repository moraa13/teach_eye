import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Vitest covers component-level unit tests under src/. Playwright e2e specs live in web/e2e/
// and are run separately via `npm run e2e` against a real stack (RELEASE Phase E).
export default defineConfig({
  plugins: [react()],
  cacheDir: "../.tmp/vitest-vite",
  test: {
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", "dist", "e2e"],
  },
});
