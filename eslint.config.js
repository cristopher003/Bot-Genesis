// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier";
import globals from "globals";

/**
 * Repo-wide flat ESLint config (ESLint 9+).
 * Applies to every TS/JS workspace member (apps/*, packages/*).
 * Python members are linted separately via ruff (see root pyproject.toml [tool.ruff]).
 */
export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/.next/**",
      "**/.turbo/**",
      "**/node_modules/**",
      "**/generated/**",
      "**/*.config.js",
      "**/coverage/**",
      // Next.js auto-generates/regenerates this on every `next dev`/`next
      // build` (apps/studio-web, Phase 7) — boilerplate triple-slash
      // reference is Next.js' own convention, not something to hand-fix.
      "**/next-env.d.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Build scripts / root config files run under Node, not a browser or
    // bundler runtime — without this, `console`/`process`/`__dirname` etc.
    // trip `no-undef` from js.configs.recommended. Frontend apps (studio-web)
    // will need their own override with globals.browser once scaffolded.
    files: ["**/*.{js,mjs,cjs}"],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    files: ["**/*.{ts,tsx,js,mjs,cjs}"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      "no-console": ["warn", { allow: ["warn", "error"] }],
    },
  },
  {
    // apps/studio-web (Next.js, Phase 7): browser + Next's implicit React
    // JSX runtime globals — without this, `window`/`document`/etc. in
    // Client Components trip `no-undef` from js.configs.recommended.
    files: ["apps/studio-web/**/*.{ts,tsx}"],
    languageOptions: {
      globals: globals.browser,
    },
  },
  eslintConfigPrettier,
);
