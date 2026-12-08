import { defineConfig } from "tsup";

// dist is committed at every release tag, so a project that installs the kit from git needs no build step.
export default defineConfig({
  entry: { "core/index": "src/core/index.ts", "next/index": "src/next/index.ts", "react/index": "src/react/index.tsx" },
  format: ["esm"],
  dts: true,
  clean: true,
  sourcemap: false,
  target: "es2022",
  external: ["@clerk/nextjs", "@clerk/nextjs/server", "@clerk/react", "next", "next/server", "react", "react/jsx-runtime", "jose"],
});
