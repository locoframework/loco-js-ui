const js = require("@eslint/js");
const globals = require("globals");
const prettier = require("eslint-plugin-prettier/recommended");

module.exports = [
  { ignores: ["dist"] },
  js.configs.recommended,
  prettier,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node, ...globals.jest },
    },
  },
];
