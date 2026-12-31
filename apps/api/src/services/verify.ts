import type { Platform, VerifyResult, VerifyStatus } from "@cs/shared";
import { prisma } from "../db/prisma";
import { env, networkName } from "../config/env";
import { getRecord } from "../blockchain/registry";
import { productHash, sessionHash } from "./hash";
import { assess, getThresholds } from "./duplicate";
import { notify, notifyAdmins } from "./audit";
import { settleRegistration } from "./product";
import { isDbDown } from "../middleware/error";
import { AppError } from "../utils/http";

export interface VerifyInput { code: string; method: string; platform?: Platform | null; sessionKey: string; requestId: string; userId?: string }

const include = {
  unit: { include: { product: { include: { manufacturer: { include: { user: true } } } }, batch: true, registrationTx: true, revocation: true } },
} as const;
const findBarcode = (code: string) =>
  prisma.barcode.findFirst({ where: { OR: [{ value: code }, { unit: { unitUid: code } }] }, include });
type Unit = NonNullable<Awaited<ReturnType<typeof findBarcode>>>["unit"];

export const explorerTx = (chainId: number | null, hash: string | null | undefined) =>
  chainId === 11155111 && hash ? `https://sepolia.etherscan.io/tx/${hash}` : null;

export function recomputeHash(u: Unit) {
  return productHash({
    unitId: u.unitUid, productId: u.product.productUid, serialNumber: u.serialNumber, manufacturerId: u.manufacturerId,
    manufacturerWallet: u.manufacturerWallet, productName: u.product.name, brand: u.product.brand,
    batchNumber: u.batch.batchNumber, manufacturingDate: u.batch.manufacturingDate, expiryDate: u.batch.expiryDate,
  });
}

interface Verdict { status: VerifyStatus; message: string; reason?: string; revocation?: VerifyResult["revocation"]; registeredAt?: number }
const failed = (reason: string): Verdict => ({ status: "FAILED", message: "This product could not be authenticated.", reason });
const unavailable = (reason: string): Verdict => ({ status: "UNAVAILABLE", message: "Verification is temporarily unavailable. This is not a verdict about the product.", reason });
const pending: Verdict = { status: "PENDING", message: "Blockchain registration is awaiting confirmation. Please check again shortly." };

async function judge(u: Unit): Promise<Verdict> {
  const dbRevocation = u.revocation ? { revokedAt: u.revocation.createdAt.toISOString(), reason: u.revocation.publicReason } : undefined;
  const revoked = (at: string, reason: string | null): Verdict => ({
    status: "REVOKED", message: "This product has been revoked. Do not rely on it.", revocation: { revokedAt: at, reason },
  });
  if (u.status === "DRAFT") return dbRevocation ? revoked(dbRevocation.revokedAt, dbRevocation.reason) : failed("The product was created but never registered on the blockchain.");
  if (u.status === "PENDING") {
    // Confirm on demand in case the manufacturer's browser was closed before confirmation.
    if (!u.registrationTxId) return pending;
    try { await settleRegistration(u.registrationTxId); }
    catch (e) { if (e instanceof AppError && e.status === 503) return unavailable(e.message); throw e; }
    const fresh = await prisma.productUnit.findUniqueOrThrow({ where: { id: u.id }, include: include.unit.include });
    return fresh.status === "PENDING" ? pending : judge(fresh);
  }
  if (u.chainId !== env.CHAIN_ID || u.contractAddress?.toLowerCase() !== env.CONTRACT_ADDRESS?.toLowerCase())
    return unavailable("This unit was registered on a different network or contract than the server is configured to read.");
  let record;
  try { record = await getRecord(u.unitDigest); }
  catch (e) { if (e instanceof AppError && e.status === 503) return unavailable(e.message); throw e; }
  if (!record) return failed("No matching blockchain record exists for this unit (invalid blockchain record).");
  const hash = recomputeHash(u);
  if (hash !== u.productHash || hash !== record.productHash)
    return failed("Product hash mismatch: the stored product details differ from what was registered on the blockchain.");
  if (record.manufacturer.toLowerCase() !== u.manufacturerWallet.toLowerCase())
    return failed("The blockchain record was written by a different manufacturer wallet.");
  if (record.revokedAt) return { ...revoked(new Date(record.revokedAt * 1000).toISOString(), u.revocation?.publicReason ?? null), registeredAt: record.registeredAt };
  if (dbRevocation) return revoked(dbRevocation.revokedAt, dbRevocation.reason);
  return { status: "VERIFIED", message: "The registered product information matches the blockchain record.", registeredAt: record.registeredAt };
}

/** Stores the scan once, then updates the unit's alert. A per-unit lock makes concurrent scans safe. */
async function recordScan(input: VerifyInput, unit: Unit | null, verdict: Verdict) {
  const t = await getThresholds();
  const sh = sessionHash(input.sessionKey);
  return prisma.$transaction(async (db) => {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${unit?.id ?? input.requestId}))`;
    const existing = await db.scanHistory.findFirst({
      where: { OR: [{ requestId: input.requestId }, { sessionHash: sh, code: input.code, createdAt: { gte: new Date(Date.now() - t.dedupeSeconds * 1000) } }] },
    });
    if (!existing) {
      await db.scanHistory.create({ data: {
        requestId: input.requestId, code: input.code, unitId: unit?.id, userId: input.userId, sessionHash: sh,
        method: input.method, platform: input.platform ?? null, result: verdict.status, reason: verdict.reason,
      } });
    }
    if (!unit) return { alert: null, scanCount: 0, previousScanAt: null, newHigh: false };
    // Outages, pending and failed checks are not customer activity and must not raise alerts.
    const counted = { unitId: unit.id, result: { in: ["VERIFIED", "DUPLICATE", "REVOKED"] as ("VERIFIED" | "DUPLICATE" | "REVOKED")[] } };
    const scans = await db.scanHistory.findMany({
      where: counted, orderBy: { createdAt: "desc" }, take: 500, select: { sessionHash: true, platform: true, createdAt: true },
    });
    const scanCount = await db.scanHistory.count({ where: counted });
    const found = verdict.status === "UNAVAILABLE" || verdict.status === "PENDING" ? null
      : assess(scans, t, { revoked: verdict.status === "REVOKED" });
    let newHigh = false;
    if (found && !existing) {
      const last = await db.duplicateAlert.findFirst({ where: { unitId: unit.id }, orderBy: { createdAt: "desc" } });
      if (last?.status === "OPEN") {
        newHigh = found.risk === "HIGH" && last.risk !== "HIGH";
        await db.duplicateAlert.update({ where: { id: last.id }, data: { risk: found.risk, reasons: found.reasons, scanCount } });
      } else if (!last || scans.filter((s) => s.createdAt > (last.reviewedAt ?? last.createdAt)).length >= t.rapidCount) {
        // A reviewed alert is only reopened after fresh activity.
        newHigh = found.risk === "HIGH";
        await db.duplicateAlert.create({ data: { unitId: unit.id, risk: found.risk, reasons: found.reasons, scanCount } });
      }
    }
    if (found && verdict.status === "VERIFIED" && found.risk !== "LOW")
      await db.scanHistory.updateMany({ where: { requestId: input.requestId }, data: { result: "DUPLICATE" } });
    return { alert: found, scanCount, previousScanAt: scans[1]?.createdAt ?? null, newHigh };
  }, { maxWait: 10_000, timeout: 15_000 }); // scans of one unit queue on the lock
}

export async function verifyCode(input: VerifyInput): Promise<VerifyResult> {
  const code = input.code.toUpperCase();
  try {
    const unit = (await findBarcode(code))?.unit ?? null;
    const verdict = unit ? await judge(unit) : failed("Unknown product identification code. No product was registered with it.");
    const scan = await recordScan({ ...input, code }, unit, verdict);
    const result: VerifyResult = { status: verdict.status, message: verdict.message, reason: verdict.reason, code, revocation: verdict.revocation };
    if (!unit) return result;
    if (scan.newHigh) {
      const body = `${unit.product.name} (${unit.unitUid}): ${scan.alert!.reasons[0]}`;
      await notifyAdmins("High-risk scan alert", body, "/admin/alerts");
      await notify(unit.product.manufacturer.userId, "High-risk scan alert", body, "/dashboard/alerts");
    }
    // A failed or unavailable check must not present stored details as if they were authentic.
    if (verdict.status === "FAILED" || verdict.status === "UNAVAILABLE") return result;
    const { product: p, batch: b } = unit;
    result.product = {
      name: p.name, brand: p.brand, category: p.category, imageUrl: p.imageUrl, productId: p.productUid, unitId: unit.unitUid,
      serialNumber: unit.serialNumber, manufacturer: p.manufacturer.companyName, batchNumber: b.batchNumber,
      manufacturingDate: b.manufacturingDate.toISOString().slice(0, 10), expiryDate: b.expiryDate?.toISOString().slice(0, 10) ?? null,
    };
    result.expired = Boolean(b.expiryDate && b.expiryDate.getTime() + 86_400_000 <= Date.now());
    if (unit.contractAddress && unit.chainId) {
      result.chain = {
        network: networkName, chainId: unit.chainId, contractAddress: unit.contractAddress, productHash: unit.productHash,
        transactionHash: unit.registrationTx?.hash ?? null,
        registeredAt: verdict.registeredAt ? new Date(verdict.registeredAt * 1000).toISOString() : null,
        confirmed: unit.status !== "PENDING", explorerUrl: explorerTx(unit.chainId, unit.registrationTx?.hash),
      };
    }
    if (verdict.status === "VERIFIED" && scan.alert && scan.alert.risk !== "LOW") {
      result.status = "DUPLICATE";
      result.message = "This code has unusual scan activity. Please check the product and purchase source.";
      result.duplicate = { scanCount: scan.scanCount, previousScanAt: scan.previousScanAt?.toISOString() ?? null, ...scan.alert };
    }
    return result;
  } catch (e) {
    if (!isDbDown(e)) throw e;
    return { ...unavailable("The product database could not be reached."), code };
  }
}
