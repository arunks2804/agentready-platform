// Builds each prototype foundation into one self-contained script that the sandboxed frame inlines.
// Run by `npm run build:foundations` (and automatically before dev, build and test).
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "src/prototype/foundations/dist",
    emptyOutDir: true,
    copyPublicDir: false,
    lib: { entry: "src/prototype/foundations/shadcn/index.tsx", formats: ["iife"], name: "shadcnFoundation", fileName: () => "shadcn.js" },
  },
});
