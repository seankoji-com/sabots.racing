import js from "@eslint/js";
import parser from "@babel/eslint-parser";
import globals from "globals";

export default [
  { ignores: ["**/.artifacts/**", "dist/**", "unity/Library/**", "unity/Player/**"] },
  {
    files: ["**/*.{js,mjs,cjs,ts}"],
    rules: js.configs.recommended.rules,
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ["**/*.ts"],
    languageOptions: {
      parser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: { babelrc: false, configFile: false, parserOpts: { plugins: ["typescript"] } },
      },
    },
    // TypeScript resolves type-only names and declarations.
    rules: { "no-undef": "off", "no-unused-vars": "off" },
  },
];
