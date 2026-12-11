import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { defineConfig } from "tsup";

// dist is committed at every release tag, so a project that installs the kit from git needs no build step.
export default defineConfig({
  entry: {
    "core/index": "src/core/index.ts",
    "account/index": "src/account/index.ts",
    "localization/index": "src/localization/index.ts",
    "node/index": "src/node/index.ts",
    "next/index": "src/next/index.ts",
    "next/account": "src/next/account.tsx",
    "react/index": "src/react/index.tsx",
  },
  format: ["esm"],
  dts: true,
  clean: true,
  sourcemap: false,
  target: "es2022",
  external: ["@clerk/nextjs", "@clerk/nextjs/server", "@clerk/react", "next", "next/server", "react", "react/jsx-runtime", "jose"],
  onSuccess: async () => {
    // The stylesheet ships as it is.
    copyFileSync("src/account/account.css", "dist/account.css");
    // The next part's account control is a client component and its bundle must open with the directive.
    const client = "dist/next/account.js";
    const code = readFileSync(client, "utf8");
    if (!code.startsWith('"use client"')) writeFileSync(client, `"use client";\n${code}`);
  },
});
