import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  "#f0f4ff",
          100: "#e0eaff",
          500: "#4f72f5",
          600: "#3d5ce8",
          700: "#2d47c9",
          900: "#1a2b7a",
        },
        surface: {
          0:   "#ffffff",
          50:  "#f8fafc",
          100: "#f1f5f9",
          200: "#e2e8f0",
          700: "#334155",
          900: "#0f172a",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      borderRadius: {
        xl: "1rem",
        "2xl": "1.25rem",
      },
      boxShadow: {
        card: "0 2px 8px 0 rgba(15,23,42,0.08)",
        "card-hover": "0 8px 24px 0 rgba(15,23,42,0.14)",
        quiz: "0 -4px 32px 0 rgba(15,23,42,0.12)",
      },
    },
  },
  plugins: [],
} satisfies Config;
