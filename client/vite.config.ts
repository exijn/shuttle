import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      "/healthz": "http://localhost:3100",
      "/socket.io": {
        target: "http://localhost:3100",
        ws: true,
      },
    },
  },
  build: {
    outDir: "dist",
    target: "es2022",
  },
});
