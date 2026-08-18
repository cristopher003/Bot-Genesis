export default {
  preset: "ts-jest/presets/default-esm",
  extensionsToTreatAsEsm: [".ts"],
  moduleFileExtensions: ["js", "json", "ts"],
  rootDir: ".",
  transform: { "^.+\\.tsx?$": ["ts-jest", { useESM: true }] },
  // Strips the `.js` from NodeNext-style relative specifiers so Jest resolves
  // the .ts source. Required by every new file too.
  moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" },
  testEnvironment: "node",
  collectCoverageFrom: ["src/**/*.(t|j)s"],
  coverageDirectory: "./coverage",
};
