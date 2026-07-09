import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  "#3a2a14",
          100: "#4e3920",
          300: "#a8762e",
          500: "#b8721c",
          600: "#985a14",
          700: "#74460f",
          900: "#3a2406",
        },
        surface: {
          0:   "#0b1530",
          50:  "#101c3d",
          100: "#16244d",
          200: "#1f3068",
          700: "#a8b5d9",
          900: "#eaf0ff",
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
        card: "0 2px 8px 0 rgba(5,10,30,0.55)",
        "card-hover": "0 8px 24px 0 rgba(5,10,30,0.65)",
        quiz: "0 -4px 32px 0 rgba(5,10,30,0.6)",
        glow: "0 0 0 1px rgba(184,114,28,0.45), 0 0 18px -4px rgba(184,114,28,0.6)",
      },
      backgroundImage: {
        grid: "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",
      },
    },
  },
  plugins: [],
} satisfies Config;
