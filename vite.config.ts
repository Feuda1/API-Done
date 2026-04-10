import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/iiko": {
        target: "https://api-ru.iiko.services",
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/iiko/, ""),
      },
    },
  },
});
