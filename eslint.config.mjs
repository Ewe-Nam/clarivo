import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const insideAnotherModule = {
  group: ["@/modules/*/*"],
  message: "Import another module through its index file only.",
};

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "no-restricted-imports": ["error", { patterns: [insideAnotherModule] }],
      "no-console": "error",
    },
  },
  {
    // Everything a person reads lives in src/lib/i18n, so the app can be translated later.
    files: ["src/**/*.tsx"],
    rules: { "react/jsx-no-literals": ["error", { noStrings: true, ignoreProps: true, allowedStrings: [] }] },
  },
  {
    // Money is bigint from end to end. A floating-point number must never get in.
    files: ["src/lib/money/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-globals": ["error", "parseFloat", "parseInt", "Number", "Math"],
      "no-restricted-properties": ["error", { property: "toFixed" }],
    },
  },
  { files: ["scripts/**", "tests/**"], rules: { "no-console": "off" } },
  globalIgnores([".next/**", "node_modules/**", "next-env.d.ts", "src/lib/supabase/database.types.ts", "docs/**", "playwright-report/**", "test-results/**"]),
]);
