import base from "./jest.config.base.mjs";

export default {
  ...base,
  testRegex: ".*\\.int-spec\\.ts$",
  testTimeout: 30_000,
  // No setupFiles: the integration tier MUST get its real DATABASE_URL from
  // the environment (compose or the CI service). Defaulting it here would let
  // a misconfigured run pass against nothing.
};
