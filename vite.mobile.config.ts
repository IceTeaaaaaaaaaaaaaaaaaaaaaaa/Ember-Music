// Builds the Android app's web bundle (mobile/) into out/mobile, which Capacitor packs into the APK.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const pkg = JSON.parse(readFileSync(resolve(__dirname, "package.json"), "utf8"));
const repo = String(pkg.repository?.url ?? "").match(/github\.com[/:]([^/]+\/[^/.]+)/)?.[1] ?? "";

export default defineConfig({
  root: resolve(__dirname, "mobile"),
  base: "./",
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __REPO__: JSON.stringify(repo) },
  build: { outDir: resolve(__dirname, "out/mobile"), emptyOutDir: true, target: "es2022" },
});
