import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { rmSync } from "node:fs";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  // The self-test's pictures (public/selftest) ship only in a self-test build.
  plugins: [react(), { name: "no-selftest", closeBundle() { if (!process.env.VITE_SELFTEST) rmSync("dist/selftest", { recursive: true, force: true }); } }],
  clearScreen: false,
  server: { port: 1420, strictPort: true, host: host || false, hmr: host ? { protocol: "ws", host, port: 1421 } : undefined, watch: { ignored: ["**/src-tauri/**"] } },
  worker: { format: "es" },
  build: { target: "safari15", chunkSizeWarningLimit: 1500 },
});
