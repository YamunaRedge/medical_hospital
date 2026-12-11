// Root ESLint flat config for the whole monorepo.
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

// BUILD_PROMPT 10.6: MUI is allowed in staff portals only.
const MUI_FORBIDDEN_APPS = [
  "apps/web-hospital/**",
  "apps/web-college/**",
  "apps/portal-patient/**",
  "apps/portal-referrer/**",
];

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.turbo/**",
      "**/.next/**",
      "**/.next-staging/**",
      "**/.next-old/**",
      "**/coverage/**",
      "reference/**",
      "packages/sdk/src/schema.d.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: { ...globals.node },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
      eqeqeq: ["error", "always"],
    },
  },
  {
    files: ["**/scripts/**", "**/*.config.*"],
    rules: { "no-console": "off" },
  },
  {
    // Web app helper scripts and e2e tests run code inside the page (page.evaluate).
    files: ["apps/web-*/scripts/**", "apps/web-*/e2e/**", "apps/web-*/src/**", "packages/ui/src/**"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: MUI_FORBIDDEN_APPS,
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@mui/*", "@mui/**"], message: "MUI is allowed in staff portals only (BUILD_PROMPT 10.6)." }] },
      ],
    },
  },
);
