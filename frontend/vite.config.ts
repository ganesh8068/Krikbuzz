import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "DEV_");
  const target = env.DEV_PROXY_TARGET || "http://127.0.0.1:3000";
  return {
    plugins: [react()],
    server: {
      port: Number(env.DEV_PORT || 5173),
      proxy: {
        "/api": target,
        "/ws": { target: target.replace(/^http/, "ws"), ws: true },
      },
    },
    build: {
      rollupOptions: {
        output: {
          entryFileNames: "app.js",
          assetFileNames: (asset) =>
            asset.names.includes("style.css")
              ? "style.css"
              : "assets/[name]-[hash][extname]",
        },
      },
    },
  };
});
