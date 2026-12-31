import { createHash, createHmac, randomBytes } from "node:crypto";
import { env } from "../config/env";

export const SCHEMA_VERSION = 1;

export interface CanonicalInput {
  unitId: string; productId: string; serialNumber: string; manufacturerId: string; manufacturerWallet: string;
  productName: string; brand: string; batchNumber: string; manufacturingDate: Date | string; expiryDate: Date | string | null;
}

const text = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ");
const date = (d: Date | string) => new Date(d).toISOString().slice(0, 10);

/** Versioned canonical payload: fixed key order, NFC text, ISO dates, lower-case address, explicit null. */
export function canonicalPayload(i: CanonicalInput): string {
  return JSON.stringify([
    ["schemaVersion", SCHEMA_VERSION],
    ["unitId", text(i.unitId)],
    ["productId", text(i.productId)],
    ["serialNumber", text(i.serialNumber)],
    ["manufacturerId", text(i.manufacturerId)],
    ["manufacturerWallet", i.manufacturerWallet.toLowerCase()],
    ["productName", text(i.productName)],
    ["brand", text(i.brand)],
    ["batchNumber", text(i.batchNumber)],
    ["manufacturingDate", date(i.manufacturingDate)],
    ["expiryDate", i.expiryDate ? date(i.expiryDate) : null],
  ]);
}
export const sha256Hex = (s: string) => `0x${createHash("sha256").update(s, "utf8").digest("hex")}`;
export const productHash = (i: CanonicalInput) => sha256Hex(canonicalPayload(i));
/** Digest written on chain in place of the readable unit ID. */
export const unitDigest = (unitUid: string) => sha256Hex(`unit:${unitUid}`);

const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O/1/I confusion
export const randomCode = (prefix: string, length: number) =>
  prefix + Array.from(randomBytes(length), (b) => ALPHABET[b % 32]).join("");
/** Keyed, one-way session identifier: scan records hold no device fingerprint or IP address. */
export const sessionHash = (key: string) => createHmac("sha256", env.BETTER_AUTH_SECRET).update(key).digest("hex");
