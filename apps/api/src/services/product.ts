import type { z } from "zod";
import type { createProductSchema } from "@cs/shared";
import { prisma, type Prisma } from "../db/prisma";
import { env } from "../config/env";
import { checkTransaction, contractAddress, getRecord } from "../blockchain/registry";
import { productHash, randomCode, SCHEMA_VERSION, unitDigest } from "./hash";
import { approvedManufacturer } from "./manufacturer";
import { audit } from "./audit";
import { bad, conflict, notFound } from "../utils/http";
import type { SessionUser } from "../middleware/auth";

export const CHUNK = 50;

export async function createProduct(user: SessionUser, input: z.output<typeof createProductSchema>) {
  const m = await approvedManufacturer(user.id);
  const key = { manufacturerId_idempotencyKey: { manufacturerId: m.id, idempotencyKey: input.idempotencyKey } };
  const again = await prisma.product.findUnique({ where: key });
  if (again) return { product: again, created: false };

  const { quantity, serialNumber, batchNumber, manufacturingDate, expiryDate, location, idempotencyKey, ...info } = input;
  const productUid = randomCode("PRD-", 12);
  const serials = Array.from({ length: quantity }, (_, i) => quantity === 1 ? serialNumber : `${serialNumber}-${String(i + 1).padStart(4, "0")}`);
  try {
    if (await prisma.productUnit.findFirst({ where: { manufacturerId: m.id, serialNumber: { in: serials } } }))
      throw conflict("One or more of these serial numbers are already registered");

    const product = await prisma.$transaction(async (db) => {
      const p = await db.product.create({ data: { ...info, productUid, manufacturerId: m.id, idempotencyKey } });
      const b = await db.batch.create({ data: {
        productId: p.id, manufacturerId: m.id, batchNumber, location, quantity,
        manufacturingDate: new Date(manufacturingDate), expiryDate: expiryDate ? new Date(expiryDate) : null,
      } });
      const units = serials.map((serial) => {
        const unitUid = randomCode("UNT-", 16);
        return {
          unitUid, unitDigest: unitDigest(unitUid), productId: p.id, batchId: b.id, manufacturerId: m.id,
          serialNumber: serial, manufacturerWallet: m.walletAddress, schemaVersion: SCHEMA_VERSION,
          productHash: productHash({
            unitId: unitUid, productId: productUid, serialNumber: serial, manufacturerId: m.id, manufacturerWallet: m.walletAddress,
            productName: p.name, brand: p.brand, batchNumber, manufacturingDate, expiryDate: expiryDate ?? null,
          }),
        };
      });
      const rows = await db.productUnit.createManyAndReturn({ data: units, select: { id: true } });
      await db.barcode.createMany({ data: rows.map((u) => ({ unitId: u.id, value: randomCode("CS", 14) })) });
      return p;
    }, { timeout: 30_000 });
    await audit(user.id, "PRODUCT_CREATED", "Product", product.id, { quantity });
    return { product, created: true };
  } catch (e) {
    const winner = await prisma.product.findUnique({ where: key }); // concurrent retry of the same request
    if (winner) return { product: winner, created: false };
    throw e;
  }
}

export async function ownedProduct(user: SessionUser, id: string) {
  const where: Prisma.ProductWhereInput = { id };
  if (user.role !== "ADMIN") where.manufacturer = { userId: user.id };
  const p = await prisma.product.findFirst({ where });
  if (!p) throw notFound("Product not found");
  return p;
}

/** Next unregistered units for one wallet transaction. Hashes come from the server, never the browser. */
export async function registrationPlan(user: SessionUser, productId: string) {
  const m = await approvedManufacturer(user.id);
  const product = await ownedProduct(user, productId);
  const pending = await prisma.blockchainTransaction.findMany({
    where: { manufacturerId: m.id, type: "REGISTER", status: "PENDING", units: { some: { productId: product.id } } },
  });
  for (const tx of pending) await settleRegistration(tx.id);
  const address = contractAddress();
  const drafts = await prisma.productUnit.findMany({
    where: { productId: product.id, status: "DRAFT", revocation: null }, orderBy: { serialNumber: "asc" }, take: CHUNK,
  });
  const units = [];
  for (const u of drafts) {
    if (u.manufacturerWallet.toLowerCase() !== m.walletAddress.toLowerCase())
      throw conflict(`These units were hashed for wallet ${u.manufacturerWallet}. Reconnect that wallet or create the batch again.`);
    // Recovers units that are already on chain (for example, the browser closed before sending the hash).
    const onChain = await getRecord(u.unitDigest);
    if (onChain && onChain.productHash === u.productHash && onChain.manufacturer.toLowerCase() === m.walletAddress.toLowerCase()) {
      await prisma.productUnit.update({ where: { id: u.id }, data: {
        status: "CONFIRMED", chainId: env.CHAIN_ID, contractAddress: address, registeredAt: new Date(onChain.registeredAt * 1000),
      } });
    } else if (onChain) throw conflict(`Unit ${u.unitUid} already has a different record on chain`);
    else units.push({ unitId: u.unitUid, digest: u.unitDigest, productHash: u.productHash });
  }
  const counts = await prisma.productUnit.groupBy({ by: ["status"], where: { productId: product.id }, _count: true });
  return {
    chainId: env.CHAIN_ID, contractAddress: address, wallet: m.walletAddress, units,
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
  };
}

export async function settleRegistration(txId: string) {
  const tx = await prisma.blockchainTransaction.findUniqueOrThrow({ where: { id: txId }, include: { units: true } });
  if (tx.status !== "PENDING") return tx;
  const wallet = tx.units[0]?.manufacturerWallet;
  const check = await checkTransaction(tx.hash, wallet);
  if (check.state === "PENDING") {
    // A wallet "speed up" or "cancel" replaces the transaction, so this hash may never appear.
    if (check.from || Date.now() - tx.createdAt.getTime() < STALE_MS) return tx;
    return releaseStale(tx.id, tx.units);
  }

  const matches = check.state === "OK" && tx.units.every((u) => check.events.some((e) =>
    e.name === "ProductRegistered" && e.args.unitId === u.unitDigest && e.args.productHash === u.productHash &&
    String(e.args.manufacturer).toLowerCase() === u.manufacturerWallet.toLowerCase()));
  return prisma.$transaction(async (db) => {
    if (!matches) {
      await db.productUnit.updateMany({ where: { registrationTxId: tx.id, status: "PENDING" }, data: { status: "DRAFT", registrationTxId: null } });
      return db.blockchainTransaction.update({
        where: { id: tx.id }, include: { units: true },
        data: { status: "FAILED", error: check.error ?? "The transaction did not register the expected units" },
      });
    }
    await db.productUnit.updateMany({ where: { registrationTxId: tx.id, status: "PENDING" }, data: { status: "CONFIRMED", registeredAt: new Date() } });
    return db.blockchainTransaction.update({
      where: { id: tx.id }, include: { units: true },
      data: { status: "CONFIRMED", blockNumber: check.blockNumber, fromAddress: check.from },
    });
  });
}

const STALE_MS = 30 * 60_000;

/** For a hash the network does not know: trust contract state, otherwise return units to draft. */
async function releaseStale(txId: string, units: { id: string; unitDigest: string; productHash: string; manufacturerWallet: string }[]) {
  const onChain: string[] = [];
  for (const u of units) {
    const r = await getRecord(u.unitDigest);
    if (r && r.productHash === u.productHash && r.manufacturer.toLowerCase() === u.manufacturerWallet.toLowerCase()) onChain.push(u.id);
  }
  return prisma.$transaction(async (db) => {
    await db.productUnit.updateMany({ where: { id: { in: onChain }, status: "PENDING" }, data: { status: "CONFIRMED", registeredAt: new Date(), registrationTxId: null } });
    await db.productUnit.updateMany({ where: { registrationTxId: txId, status: "PENDING" }, data: { status: "DRAFT", registrationTxId: null } });
    return db.blockchainTransaction.update({ where: { id: txId }, include: { units: true }, data: { status: "FAILED", error: "The network never saw this transaction. It was probably replaced or cancelled in the wallet." } });
  });
}

/** Records a submitted hash as PENDING, then confirms it from the chain. Safe to call repeatedly. */
export async function confirmRegistration(user: SessionUser, productId: string, hash: string, unitIds: string[]) {
  const m = await approvedManufacturer(user.id);
  const product = await ownedProduct(user, productId);
  const txKey = hash.toLowerCase();
  let tx = await prisma.blockchainTransaction.findUnique({ where: { hash: txKey } });
  if (tx && (tx.manufacturerId !== m.id || tx.type !== "REGISTER")) throw conflict("This transaction hash is already in use");
  if (!tx || tx.status === "FAILED") {
    const units = await prisma.productUnit.findMany({ where: { productId: product.id, unitUid: { in: unitIds }, status: "DRAFT" } });
    if (!units.length || units.length !== unitIds.length) throw bad("These units are not awaiting registration");
    const address = contractAddress();
    tx = await prisma.$transaction(async (db) => {
      const t = await db.blockchainTransaction.upsert({
        where: { hash: txKey },
        create: { hash: txKey, type: "REGISTER", chainId: env.CHAIN_ID, contractAddress: address, manufacturerId: m.id, fromAddress: m.walletAddress, unitIds },
        update: { status: "PENDING", error: null },
      });
      const claimed = await db.productUnit.updateMany({
        where: { id: { in: units.map((u) => u.id) }, status: "DRAFT" },
        data: { status: "PENDING", registrationTxId: t.id, chainId: env.CHAIN_ID, contractAddress: address },
      });
      if (claimed.count !== units.length) throw conflict("These units are already being registered");
      return t;
    });
    await audit(user.id, "REGISTRATION_SUBMITTED", "BlockchainTransaction", tx.id, { hash: txKey, units: unitIds.length });
  }
  const settled = await settleRegistration(tx.id);
  return { status: settled.status, hash: settled.hash, error: settled.error, units: unitIds.length };
}

export async function revokeUnit(user: SessionUser, productId: string, input: { unitId: string; reason: string; publicReason?: string; txHash?: string }) {
  const product = await ownedProduct(user, productId);
  const unit = await prisma.productUnit.findFirst({ where: { productId: product.id, unitUid: input.unitId }, include: { revocation: true } });
  if (!unit) throw notFound("Unit not found");
  if (unit.revocation) return { status: "CONFIRMED" as const, revokedAt: unit.revocation.createdAt };
  if (unit.status === "PENDING") throw conflict("Wait for the registration to confirm before revoking");

  if (unit.status === "CONFIRMED") {
    if (!input.txHash) throw bad("Sign the revocation in your wallet first", "TX_REQUIRED");
    const hash = input.txHash.toLowerCase();
    const check = await checkTransaction(hash);
    if (check.state === "PENDING") return { status: "PENDING" as const };
    if (check.state === "FAILED" || !check.events.some((e) => e.name === "ProductRevoked" && e.args.unitId === unit.unitDigest))
      throw bad(check.error ?? "That transaction did not revoke this unit");
    await prisma.blockchainTransaction.upsert({
      where: { hash }, update: {},
      create: { hash, type: "REVOKE", status: "CONFIRMED", chainId: env.CHAIN_ID, contractAddress: contractAddress(), fromAddress: check.from, blockNumber: check.blockNumber, manufacturerId: unit.manufacturerId, unitIds: [unit.unitUid] },
    });
  }
  const [rev] = await prisma.$transaction([
    prisma.productRevocation.create({ data: { unitId: unit.id, reason: input.reason, publicReason: input.publicReason || null, revokedByUserId: user.id, txHash: input.txHash?.toLowerCase() } }),
    prisma.productUnit.update({ where: { id: unit.id }, data: { status: "REVOKED" } }),
  ]);
  await audit(user.id, "PRODUCT_REVOKED", "ProductUnit", unit.id, { reason: input.reason });
  return { status: "CONFIRMED" as const, revokedAt: rev.createdAt };
}
