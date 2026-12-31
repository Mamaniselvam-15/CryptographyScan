import type { Request, Response } from "express";
import { prisma, type Prisma } from "../db/prisma";
import { reportSchema, verifySchema } from "../validators";
import { explorerTx, verifyCode } from "../services/verify";
import { chainStatus, getRecord } from "../blockchain/registry";
import { notifyAdmins } from "../services/audit";
import { dateRange, list, listQuery, notFound, ok, oneOf, param, parse } from "../utils/http";

export async function verify(req: Request, res: Response) {
  const input = parse(verifySchema, req.body);
  const result = await verifyCode({ ...input, userId: req.user?.id });
  ok(res, result, result.status === "UNAVAILABLE" ? 503 : 200);
}

/** Customers see their own history; manufacturers see scans of their units; admins see all. */
export async function scanHistory(req: Request, res: Response) {
  const q = parse(listQuery, req.query);
  const u = req.user!;
  const mine = req.query.scope === "mine";
  const where: Prisma.ScanHistoryWhereInput = { createdAt: dateRange(q) };
  if (mine || u.role === "CUSTOMER") where.userId = u.id;
  else if (u.role === "MANUFACTURER") where.unit = { product: { manufacturer: { userId: u.id } } };
  const result = oneOf(q.status, ["VERIFIED", "DUPLICATE", "FAILED", "REVOKED", "PENDING", "UNAVAILABLE"] as const);
  if (result) where.result = result;
  if (q.q) where.code = { contains: q.q.toUpperCase() };
  await list(res, q, "scans", () => prisma.scanHistory.count({ where }),
    (p) => prisma.scanHistory.findMany({ where, ...p, orderBy: { createdAt: q.order }, include: { unit: { include: { product: { select: { name: true } } } } } }),
    (s) => ({ id: s.id, code: s.code, product: s.unit?.product.name ?? "Unknown", serialNumber: s.unit?.serialNumber ?? "", result: s.result, method: s.method, platform: s.platform, createdAt: s.createdAt }));
}

export async function report(req: Request, res: Response) {
  const data = parse(reportSchema, req.body);
  const saved = await prisma.suspiciousReport.create({ data: { ...data, code: data.code.toUpperCase(), userId: req.user?.id } });
  await notifyAdmins("Suspicious product report", `Code ${saved.code}`, "/admin/reports");
  ok(res, { reference: saved.id }, 201);
}

export async function status(_req: Request, res: Response) { ok(res, await chainStatus()); }

export async function record(req: Request, res: Response) {
  const unit = await prisma.productUnit.findFirst({ where: { unitUid: param(req, "unitId").toUpperCase(), status: { not: "DRAFT" } }, include: { registrationTx: true } });
  if (!unit) throw notFound("No blockchain record for that unit");
  const r = await getRecord(unit.unitDigest);
  if (!r) throw notFound("No blockchain record for that unit");
  ok(res, { unitId: unit.unitUid, digest: unit.unitDigest, ...r, transactionHash: unit.registrationTx?.hash ?? null, explorerUrl: explorerTx(unit.chainId, unit.registrationTx?.hash) });
}

export async function transactions(req: Request, res: Response) {
  const q = parse(listQuery, req.query);
  const where: Prisma.BlockchainTransactionWhereInput = { createdAt: dateRange(q) };
  if (req.user!.role !== "ADMIN") {
    const m = await prisma.manufacturer.findUnique({ where: { userId: req.user!.id } });
    where.manufacturerId = m?.id ?? "none";
  }
  const s = oneOf(q.status, ["PENDING", "CONFIRMED", "FAILED"] as const);
  if (s) where.status = s;
  if (q.q) where.hash = { contains: q.q.toLowerCase() };
  await list(res, q, "transactions", () => prisma.blockchainTransaction.count({ where }),
    (p) => prisma.blockchainTransaction.findMany({ where, ...p, orderBy: { createdAt: q.order } }),
    (t) => ({ id: t.id, hash: t.hash, type: t.type, status: t.status, chainId: t.chainId, block: t.blockNumber, units: t.unitIds.length, error: t.error, createdAt: t.createdAt, explorerUrl: explorerTx(t.chainId, t.hash) }));
}

export async function publicStats(_req: Request, res: Response) {
  const [manufacturers, units, scans] = await Promise.all([
    prisma.manufacturer.count({ where: { status: "APPROVED" } }),
    prisma.productUnit.count({ where: { status: "CONFIRMED" } }),
    prisma.scanHistory.count(),
  ]);
  ok(res, { manufacturers, units, scans });
}

export async function notifications(req: Request, res: Response) {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.notification.count({ where: { userId: req.user!.id, readAt: null } }),
  ]);
  ok(res, { items, unread });
}
export async function readNotifications(req: Request, res: Response) {
  await prisma.notification.updateMany({ where: { userId: req.user!.id, readAt: null }, data: { readAt: new Date() } });
  ok(res, {});
}
