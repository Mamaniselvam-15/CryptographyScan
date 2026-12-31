import { describe, expect, it } from "vitest";

Object.assign(process.env, {
  NODE_ENV: "test", DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://postgres@127.0.0.1:5433/cstest",
  BETTER_AUTH_SECRET: "test-only-secret-0123456789abcdefghij", BETTER_AUTH_URL: "http://localhost:3000", FRONTEND_URL: "http://localhost:3000", CHAIN_ID: "31337",
});
const { canonicalPayload, productHash } = await import("../src/services/hash");
const { assess, DEFAULT_THRESHOLDS: T } = await import("../src/services/duplicate");
const { csv } = await import("../src/utils/http");

const base = {
  unitId: "UNT-A", productId: "PRD-A", serialNumber: "SN-1", manufacturerId: "m1", manufacturerWallet: "0xAbCdEf0000000000000000000000000000000001",
  productName: "Caf\u00e9  Mug", brand: "Acme", batchNumber: "B1", manufacturingDate: "2026-01-05", expiryDate: null,
};

describe("SHA-256 canonical hashing", () => {
  it("is deterministic across equivalent inputs", () => {
    const same = { ...base, productName: " Cafe\u0301 Mug ", manufacturerWallet: base.manufacturerWallet.toLowerCase(), manufacturingDate: new Date("2026-01-05T00:00:00Z") };
    expect(productHash(same)).toBe(productHash(base));
    expect(productHash(base)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(canonicalPayload(base)).toContain('["expiryDate",null]');
  });
  it("changes when any registered field changes", () => {
    for (const key of Object.keys(base) as (keyof typeof base)[]) {
      const changed = { ...base, [key]: key === "manufacturingDate" || key === "expiryDate" ? "2027-02-02" : `${base[key]}x` };
      expect(productHash(changed), key).not.toBe(productHash(base));
    }
  });
});

describe("duplicate rules", () => {
  const now = new Date("2026-06-01T12:00:00Z");
  const scan = (session: string, minutesAgo: number, platform: string | null = null) => ({ sessionHash: session, platform, createdAt: new Date(now.getTime() - minutesAgo * 60_000) });
  const run = (s: ReturnType<typeof scan>[], revoked = false) => assess(s, T, { now, revoked });
  it("does not flag a first or a single repeat scan", () => {
    expect(run([scan("a", 0)])).toBeNull();
    expect(run([scan("a", 0), scan("a", 60)])).toBeNull();
  });
  it("grades risk and gives reasons", () => {
    expect(run([scan("a", 0), scan("a", 2000), scan("b", 3000)])?.risk).toBe("LOW");
    expect(run([scan("a", 0), scan("a", 1), scan("a", 2)])?.risk).toBe("MEDIUM");
    expect(run([scan("a", 0, "AMAZON"), scan("a", 600, "FLIPKART")])?.reasons[0]).toContain("marketplaces");
    expect(run(Array.from({ length: 10 }, (_, i) => scan(`s${i}`, i * 60)))?.risk).toBe("HIGH");
    expect(run([scan("a", 0)], true)?.risk).toBe("HIGH");
  });
});

describe("CSV export", () => {
  it("quotes values and neutralises formulas", () => {
    expect(csv([{ a: '=HYPERLINK("x")', b: null }])).toBe('"a","b"\r\n"\'=HYPERLINK(""x"")",""');
  });
});
