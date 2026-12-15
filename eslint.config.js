const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  { ignores: ["node_modules/**", "docs/**", "**/*.zip", ".claude/**"] },
  js.configs.recommended,
  { linterOptions: { reportUnusedDisableDirectives: "off" } },
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        ...globals.browser,
        ...globals.serviceworker,
        chrome: "readonly",
        module: "writable"
      }
    },
    rules: {
      // Extension files are classic scripts sharing globals (shared.js,
      // settings.js, i18n.js ...), so cross-file references are expected.
      "no-undef": "off",
      "no-shadow": "warn",
      // vars: "local" - top-level functions/consts in classic scripts are
      // globals consumed by other files, so only flag unused locals.
      "no-unused-vars": ["warn", { vars: "local", args: "none", caughtErrors: "none" }],
      "no-useless-assignment": "warn",
      "no-func-assign": "warn",
      "no-empty": ["error", { allowEmptyCatch: true }]
    }
  },
  {
    files: ["eslint.config.js", "test/**/*.js", "scripts/**/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { ...globals.node }
    }
  }
];
