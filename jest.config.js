const preset = require("jest-expo/jest-preset");

/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  // With an empty cache, as in CI, the first test to draw a screen also waits
  // for the parts of React Native it uses to be compiled.
  testTimeout: 20_000,
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    // Metro takes the icons' ES modules; Jest, those it needn't compile.
    "^lucide-react-native/icons/(.*)$":
      "<rootDir>/node_modules/lucide-react-native/dist/cjs/icons/$1.js",
  },
  testPathIgnorePatterns: ["/node_modules/", "/android/", "/ios/"],
  // @kiflet/api is published as an ES module, which Jest must compile.
  transformIgnorePatterns: preset.transformIgnorePatterns.map((pattern) =>
    pattern.replace("(?!(", "(?!(@kiflet|"),
  ),
};
