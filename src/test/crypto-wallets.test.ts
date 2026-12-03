import { describe, expect, it } from "vitest";
import { type CryptoWallet, cryptoToMinor, validateCryptoWallets } from "@/lib/settings";

const base: CryptoWallet = {
  id: "usdt-trc20", name: "USDT Tether", symbol: "USDT", network: "TRC20",
  address: "TXyz1234567890abcdefGHIJKLmnop", min_amount: 10, mvr_rate: 21, visible: true,
};

describe("crypto wallet settings", () => {
  it("accepts a complete visible wallet", () => {
    expect(validateCryptoWallets([base])).toBeNull();
  });
  it("blocks showing a wallet without an address", () => {
    expect(validateCryptoWallets([{ ...base, address: "" }])).toMatch(/address/);
  });
  it("allows saving a hidden wallet without an address", () => {
    expect(validateCryptoWallets([{ ...base, address: "", visible: false }])).toBeNull();
  });
  it("requires a rate above 0 for visible wallets", () => {
    expect(validateCryptoWallets([{ ...base, mvr_rate: 0 }])).toMatch(/Rate/);
  });
  it("credits coins at the wallet's MVR rate", () => {
    expect(cryptoToMinor(10, 21)).toBe(21000);
  });
});
