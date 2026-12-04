import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { mockApi } from "./mock/server";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  const mock = env.VITE_API_MODE !== "real";
  const target = env.VITE_PROXY_TARGET || "http://127.0.0.1:8000";
  const proxy = {
    "/team-api": { target, changeOrigin: true, rewrite: (path: string) => path.replace(/^\/team-api/, "/api") },
    ...(!mock ? { "/api": { target, changeOrigin: true } } : {}),
  };
  return {
    plugins: [react(), tailwindcss(), ...(mock ? [mockApi()] : [])],
    server: { port: 5173, host: "127.0.0.1", proxy },
    preview: { host: "127.0.0.1", proxy },
  };
});
