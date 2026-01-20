import { defineConfig } from "eslint/config";
import globals from "globals";
import eslintJs from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import tseslint from "typescript-eslint";

export default defineConfig(
  { files: ["**/*.js", "**/*.cjs", "**.*.mjs", "**/*.ts", "**/*.cts", "**.*.mts"] },
  eslintJs.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
      parserOptions: {
        projectService: true,
      },
    },
    plugins: {
      "@stylistic": stylistic,
      "@typescript-eslint": tseslint.plugin,
    },
    rules: {
      "no-unused-vars": "warn",
      "prefer-const": "warn",
      "@stylistic/comma-dangle": ["warn", "always-multiline"],
      "@stylistic/eol-last": ["warn", "always"],
      "@stylistic/no-extra-semi": "warn",
      "@stylistic/quotes": ["warn", "double", { "avoidEscape": true }],
      "@stylistic/semi": "warn",
      "@stylistic/semi-style": ["warn", "last"],
    },
  },
);
