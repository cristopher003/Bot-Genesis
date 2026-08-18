import { decryptSecret, encryptSecret, parseSecretsMasterKey } from "./secret-crypto.js";

describe("secret-crypto", () => {
  const key = parseSecretsMasterKey("0707070707070707070707070707070707070707070707070707070707070707");

  it("round-trips plaintext", () => {
    const cipher = encryptSecret("sk-test-value", key);
    expect(cipher).not.toContain("sk-test-value");
    expect(decryptSecret(cipher, key)).toBe("sk-test-value");
  });

  it("rejects wrong key length", () => {
    expect(() => parseSecretsMasterKey("too-short")).toThrow(/32 bytes/);
  });
});
