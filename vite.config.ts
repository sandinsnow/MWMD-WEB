import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * 纯静态离线构建配置：相对路径 base 保证子路径部署与本地静态打开均可用。
 */
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    target: "es2021",
    outDir: "dist",
  },
});
