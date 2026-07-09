import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5300,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      // Server-side image URLs come back as `/uploads/image/{id}` (no /api prefix —
      // they're meant to be embedded directly in <img src>). Proxy them straight to
      // the backend in dev; nginx does the same in prod (see web/nginx.conf).
      "/uploads": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
});
