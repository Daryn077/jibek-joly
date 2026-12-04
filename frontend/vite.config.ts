import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// В dev-режиме запросы /api проксируются на FastAPI (порт 8000), поэтому CORS не мешает.
// Адрес backend можно переопределить переменной VITE_PROXY_TARGET.
const target = process.env.VITE_PROXY_TARGET ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      "/api": { target, changeOrigin: true },
    },
  },
});
