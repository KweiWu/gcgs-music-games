import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Real-time 120fps Arcade stage opts out of React Compiler ("use no memo")
    // and intentionally reads frame-synchronized refs during render.
    files: ["src/components/arcade/**"],
    rules: {
      "react-hooks/refs": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "dist/**",
    "scripts/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
