import base from "./jest.config.base.mjs";

export default {
  ...base,
  testRegex: ".*\\.spec\\.ts$",
  // LOAD-BEARING: "foo.int-spec.ts" ALSO matches `.*\.spec\.ts$`, so without
  // this the unit tier would try to run the integration tier against no
  // database. Discovered by reading the existing testRegex, not by CI failing.
  testPathIgnorePatterns: ["/node_modules/", "\\.int-spec\\.ts$"],
  setupFiles: ["<rootDir>/test/jest.setup.ts"],
};
