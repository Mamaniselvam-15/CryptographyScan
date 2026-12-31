import type { Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { getAddress, verifyMessage } from "ethers";
import { prisma } from "../db/prisma";
import { env } from "../config/env";
import { manufacturerProfileSchema, walletChallengeSchema, walletVerifySchema } from "../validators";
import { isAuthorizedOnChain } from "../blockchain/registry";
import { myManufacturer, viewManufacturer } from "../services/manufacturer";
import { audit, notifyAdmins } from "../services/audit";
import { bad, conflict, ok, parse } from "../utils/http";

export async function apply(req: Request, res: Response) {
  const data = parse(manufacturerProfileSchema, req.body);
  const user = req.user!;
  const existing = await prisma.manufacturer.findUnique({ where: { userId: user.id } });
  if (existing && existing.status !== "REJECTED") throw conflict("You have already submitted an application");
  const m = await prisma.$transaction(async (db) => {
    const saved = await db.manufacturer.upsert({
      where: { userId: user.id }, create: { ...data, userId: user.id }, update: { ...data, status: "PENDING", rejectionReason: null }, include: { wallet: true },
    });
    await db.user.update({ where: { id: user.id }, data: { role: "MANUFACTURER" } });
    return saved;
  });
  await audit(user.id, "MANUFACTURER_APPLIED", "Manufacturer", m.id);
  await notifyAdmins("New manufacturer application", m.companyName, "/admin/manufacturers");
  ok(res, viewManufacturer(m), 201);
}

export async function me(req: Request, res: Response) {
  let m = await myManufacturer(req.user!.id);
  if (m.status === "PENDING_AUTHORIZATION" && m.wallet?.address) {
    // Stay in sync with the chain; if it cannot be read, keep the current status.
    const authorized = await isAuthorizedOnChain(m.wallet.address).catch(() => false);
    if (authorized) m = await prisma.manufacturer.update({ where: { id: m.id }, data: { status: "APPROVED", wallet: { update: { authorizedAt: new Date() } } }, include: { wallet: true } });
  }
  ok(res, viewManufacturer(m));
}

export async function update(req: Request, res: Response) {
  const data = parse(manufacturerProfileSchema.partial(), req.body);
  const m = await myManufacturer(req.user!.id);
  if (m.status === "APPROVED" && ((data.companyName && data.companyName !== m.companyName) || (data.registrationNumber && data.registrationNumber !== m.registrationNumber)))
    throw bad("Company name and registration number are locked after approval");
  const saved = await prisma.manufacturer.update({ where: { id: m.id }, data, include: { wallet: true } });
  await audit(req.user!.id, "PROFILE_UPDATED", "Manufacturer", m.id);
  ok(res, viewManufacturer(saved));
}

export async function challenge(req: Request, res: Response) {
  const address = getAddress(parse(walletChallengeSchema, req.body).address.toLowerCase());
  const m = await myManufacturer(req.user!.id);
  const owner = await prisma.wallet.findUnique({ where: { address } });
  if (owner && owner.manufacturerId !== m.id) throw conflict("This wallet is linked to another manufacturer");
  const message = [
    "CryptographyScan wallet ownership proof", `Site: ${env.FRONTEND_URL}`, `Account: ${req.user!.id}`, `Wallet: ${address}`,
    `Chain ID: ${env.CHAIN_ID}`, `Nonce: ${randomBytes(16).toString("hex")}`, "Signing this message costs no gas and grants no permissions.",
  ].join("\n");
  const data = { pendingAddress: address, challengeMessage: message, challengeExpires: new Date(Date.now() + 5 * 60_000) };
  await prisma.wallet.upsert({ where: { manufacturerId: m.id }, create: { manufacturerId: m.id, ...data }, update: data });
  ok(res, { message, expiresAt: data.challengeExpires });
}

export async function verifyWallet(req: Request, res: Response) {
  const { signature } = parse(walletVerifySchema, req.body);
  const m = await myManufacturer(req.user!.id);
  const w = m.wallet;
  if (!w?.challengeMessage || !w.pendingAddress || !w.challengeExpires) throw bad("Request a new signing challenge first");
  // Single use: the challenge is cleared before the signature is checked.
  const claimed = await prisma.wallet.updateMany({ where: { id: w.id, challengeMessage: w.challengeMessage }, data: { challengeMessage: null } });
  if (!claimed.count || w.challengeExpires < new Date()) throw bad("The signing challenge expired. Request a new one.");
  let signer: string;
  try { signer = verifyMessage(w.challengeMessage, signature); } catch { throw bad("Invalid signature"); }
  if (signer.toLowerCase() !== w.pendingAddress.toLowerCase()) throw bad("The signature does not match this wallet");
  const changed = w.address !== w.pendingAddress;
  await prisma.wallet.update({ where: { id: w.id }, data: { address: w.pendingAddress, verifiedAt: new Date(), pendingAddress: null, challengeExpires: null, ...(changed && { authorizedAt: null }) } });
  // A new wallet needs new on-chain authorization.
  if (changed && (m.status === "APPROVED" || m.status === "PENDING_AUTHORIZATION")) {
    await prisma.manufacturer.update({ where: { id: m.id }, data: { status: "PENDING" } });
    await notifyAdmins("Manufacturer changed wallet", `${m.companyName} needs re-authorization`, "/admin/manufacturers");
  }
  await audit(req.user!.id, "WALLET_VERIFIED", "Manufacturer", m.id, { address: w.pendingAddress });
  ok(res, { address: w.pendingAddress });
}
