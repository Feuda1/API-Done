/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "#050507",
        surface: "#0b0c0f",
        "surface-muted": "#13141a",
        "surface-highlight": "#1d1f27",
        border: "#1f2230",
        accent: "#7c5cff",
        "accent-muted": "#5c45bf",
        danger: "#ff5c8d",
        success: "#2bd4a7",
        warning: "#f7b955",
        text: {
          DEFAULT: "#f4f6fb",
          muted: "#a9afc7",
          subtle: "#7d84a3",
        },
      },
      fontFamily: {
        sans: ["'Inter Variable'", "Inter", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "Menlo", "monospace"],
      },
      boxShadow: {
        glow: "0 0 50px rgba(124, 92, 255, 0.35)",
        card: "0 0 0 1px rgba(255,255,255,0.03)",
      },
      borderRadius: {
        xl: "1.25rem",
      },
    },
  },
  plugins: [],
};
