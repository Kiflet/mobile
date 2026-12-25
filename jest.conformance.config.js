const { moduleNameMapper, transformIgnorePatterns } = require("./jest.config.js");
const { transform } = require("jest-expo/jest-preset");

// The sync engine against the real backend (README.md, "Against the backend").
// In plain Node, without React Native's setup, which puts a mock in fetch's place.
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  testMatch: ["<rootDir>/test/conformance/*.conformance.ts"],
  testTimeout: 120_000,
  moduleNameMapper,
  transform,
  transformIgnorePatterns,
};
