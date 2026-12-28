const { defineConfig } = require("eslint/config");
const expo = require("eslint-config-expo/flat");
const prettier = require("eslint-config-prettier");

module.exports = defineConfig([
  expo,
  prettier,
  {
    // The core runs in Node, where it is tested without a phone: what it needs
    // from the phone comes in through `Work` and `SyncWork` (docs/architecture.md, section 3).
    files: ["src/{actions,api,data,domain,location,push,session,sync,uploads}/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "react",
            "react-*",
            "@react-native*",
            "expo",
            "expo-*",
            "@/platform/*",
          ],
        },
      ],
    },
  },
  {
    files: ["{app,src}/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name='get'][arguments.0.tag.name='sql']",
          message: "It leaves the statement open on the phone: rowOf (src/data/db.ts).",
        },
      ],
    },
  },
  {
    ignores: ["node_modules/*", "android/*", "ios/*", ".expo/*", "dist/*", "coverage/*"],
  },
]);
