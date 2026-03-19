import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const apiTarget = process.env.VITE_API_TARGET ?? "http://127.0.0.1:8787";
const devHost = process.env.VITE_DEV_HOST ?? "0.0.0.0";
const devPort = Number(process.env.VITE_DEV_PORT ?? "8790");
const hmrHost = process.env.VITE_HMR_HOST?.trim();
const hmrProtocol = process.env.VITE_HMR_PROTOCOL === "wss" ? "wss" : "ws";

export default defineConfig({
  plugins: [react()],
  server: {
    host: devHost,
    port: devPort,
    strictPort: true,
    allowedHosts: true,
    proxy: { "/api": { target: apiTarget, changeOrigin: true } },
    hmr: hmrHost
      ? {
          host: hmrHost,
          clientPort: devPort,
          protocol: hmrProtocol,
        }
      : undefined,
  },
});
