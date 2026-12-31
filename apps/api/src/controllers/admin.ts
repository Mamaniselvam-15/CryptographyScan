import type { Request, Response } from "express";
import { prisma, type Prisma } from "../db/prisma";
import { env } from "../config/env";
import { checkTransaction, contractAddress, isAuthorizedOnChain } from "../blockchain/registry";
import { manufacturerActionSchema, reviewSchema, thresholdsSchema, userUpdateSchema } from "../validators";
import { getThresholds } from "../services/duplicate";
import { viewManufacturer } from "../services/manufacturer";
import { audit, notify } from "../services/audit";
import { bad, conflict, dateRange, list, listQuery, notFound, ok, oneOf, param, parse } from "../utils/http";

const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });
const review = ["OPEN", "RESOLVED", "DISMISSED"] as const;

export async function users(req: Request, res: Response) {
  const q = parse(listQuery, req.query);
  const where: Prisma.UserWhereInput = { createdAt: dateRange(q) };
  if (q.q) where.OR = [{ name: contains(q.q) }, { email: contains(q.q) }];
  const role = oneOf(q.status, ["ADMIN", "MANUFACTURER", "CUSTOMER"] as const);
  if (role) where.role = role;
  const sort = oneOf(q.sort, ["name", "email", "createdAt"] as const) ?? "createdAt";
  await list(res, q, "users", () => prisma.user.count({ where }),
    (p) => prisma.user.findMany({ where, ...p, orderBy: { [sort]: q.order } }),
    (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, disabled: u.disabled, createdAt: u.createdAt }));
}

export async function updateUser(req: Request, res: Response) {
  const { disabled } = parse(userUpdateSchema, req.body);
  const id = param(req, "id");
  if (id === req.user!.id) throw bad("You cannot disable your own account");
  if (!(await prisma.user.findUnique({ where: { id } }))) throw notFound("User not found");
  await prisma.user.update({ where: { id }, data: { disabled } });
  if (disabled) await prisma.session.deleteMany({ where: { userId: id } });
  await audit(req.user!.id, disabled ? "USER_DISABLED" : "USER_ENABLED", "User", id);
  ok(res, {});
}

export async function manufacturers(req: Request, res: Response) {
  const q = parse(listQuery, req.query);
  const where: Prisma.ManufacturerWhereInput = { createdAt: dateRange(q) };
  if (q.q) where.OR = [{ companyName: contains(q.q) }, { registrationNumber: contains(q.q) }, { user: { email: contains(q.q) } }];
  const s = oneOf(q.status, ["PENDING", "PENDING_AUTHORIZATION", "APPROVED", "REJECTED", "SUSPENDED"] as const);
  if (s) where.status = s;
  await list(res, q, "manufacturers", () => prisma.manufacturer.count({ where }),
    (p) => prisma.manufacturer.findMany({ where, ...p, orderBy: { createdAt: q.order }, include: { user: { select: { email: true } }, wallet: true } }),
    (m) => {
      const { user, wallet, ...rest } = viewManufacturer(m);
      return { ...rest, email: user.email, walletAddress: wallet?.address ?? null, walletVerified: Boolean(wallet?.verifiedAt), authorizedAt: wallet?.authorizedAt ?? null };
    });
}

/** Approval is final only once the contract itself reports the wallet as authorized. */
export async function updateManufacturer(req: Request, res: Response) {
  const { action, reason, txHash } = parse(manufacturerActionSchema, req.body);
  const m = await prisma.manufacturer.findUnique({ where: { id: param(req, "id") }, include: { wallet: true } });
  if (!m) throw notFound("Manufacturer not found");
  const wallet = m.wallet?.address;

  if (txHash) {
    const hash = txHash.toLowerCase();
    const check = await checkTransaction(hash);
    const type = action === "suspend" || action === "reject" ? "REMOVE" : "AUTHORIZE";
    const event = type === "REMOVE" ? "ManufacturerRemoved" : "ManufacturerAuthorized";
    if (check.state === "OK" && !check.events.some((e) => e.name === event && String(e.args.manufacturer).toLowerCase() === wallet?.toLowerCase()))
      throw bad("That transaction does not apply to this manufacturer's wallet");
    const status = check.state === "OK" ? "CONFIRMED" : check.state === "FAILED" ? "FAILED" : "PENDING";
    const data = { status, blockNumber: check.blockNumber, error: check.error, fromAddress: check.from } as const;
    await prisma.blockchainTransaction.upsert({
      where: { hash }, update: data,
      create: { hash, type, chainId: env.CHAIN_ID, contractAddress: contractAddress(), manufacturerId: m.id, unitIds: [], ...data },
    });
  }

  let status = m.status;
  if (action === "reject") {
    if (m.status === "APPROVED") throw conflict("Suspend an approved manufacturer instead");
    status = "REJECTED";
  } else if (action === "suspend") status = "SUSPENDED";
  else {
    if (action === "sync" && !["PENDING_AUTHORIZATION", "APPROVED"].includes(m.status)) throw conflict("Approve the application first");
    if (!wallet) throw conflict("The manufacturer has not verified a wallet yet");
    status = (await isAuthorizedOnChain(wallet)) ? "APPROVED" : "PENDING_AUTHORIZATION";
  }
  await prisma.manufacturer.update({ where: { id: m.id }, data: { status, rejectionReason: action === "reject" || action === "suspend" ? reason ?? null : null } });
  if (m.wallet) await prisma.wallet.update({ where: { id: m.wallet.id }, data: { authorizedAt: status === "APPROVED" ? new Date() : null } });
  await audit(req.user!.id, `MANUFACTURER_${action.toUpperCase()}`, "Manufacturer", m.id, { status, reason: reason ?? null });
  if (status !== m.status) await notify(m.userId, "Application update", `Your manufacturer status is now ${status.replaceAll("_", " ").toLowerCase()}`, "/dashboard");
  ok(res, { status });
}

export async function alerts(req: Request, res: Response) {
  const q = parse(listQuery, req.query);
  const where: Prisma.DuplicateAlertWhereInput = { createdAt: dateRange(q) };
  if (req.user!.role !== "ADMIN") where.unit = { product: { manufacturer: { userId: req.user!.id } } };
  const s = oneOf(q.status, review);
  if (s) where.status = s;
  if (q.q) where.AND = { unit: { OR: [{ unitUid: contains(q.q) }, { product: { name: contains(q.q) } }] } };
  await list(res, q, "duplicate-alerts", () => prisma.duplicateAlert.count({ where }),
    (p) => prisma.duplicateAlert.findMany({ where, ...p, orderBy: { updatedAt: q.order }, include: { unit: { include: { product: { select: { name: true } } } } } }),
    (a) => ({ id: a.id, product: a.unit.product.name, unitId: a.unit.unitUid, serialNumber: a.unit.serialNumber, risk: a.risk, reasons: a.reasons.join("; "), scanCount: a.scanCount, status: a.status, note: a.note, updatedAt: a.updatedAt }));
}
export async function updateAlert(req: Request, res: Response) {
  const data = parse(reviewSchema, req.body);
  const id = param(req, "id");
  await prisma.duplicateAlert.update({ where: { id }, data: { ...data, reviewedBy: req.user!.id, reviewedAt: new Date() } }).catch(() => { throw notFound("Alert not found"); });
  await audit(req.user!.id, `ALERT_${data.status}`, "DuplicateAlert", id);
  ok(res, {});
}

export async function reports(req: Request, res: Response) {
  const q = parse(listQuery, req.query);
  const where: Prisma.SuspiciousReportWhereInput = { createdAt: dateRange(q) };
  const s = oneOf(q.status, review);
  if (s) where.status = s;
  if (q.q) where.OR = [{ code: contains(q.q) }, { reason: contains(q.q) }];
  await list(res, q, "reports", () => prisma.suspiciousReport.count({ where }),
    (p) => prisma.suspiciousReport.findMany({ where, ...p, orderBy: { createdAt: q.order } }),
    (r) => ({ id: r.id, code: r.code, reason: r.reason, platform: r.platform, contactEmail: r.contactEmail, status: r.status, note: r.note, createdAt: r.createdAt }));
}
export async function updateReport(req: Request, res: Response) {
  const data = parse(reviewSchema, req.body);
  const id = param(req, "id");
  await prisma.suspiciousReport.update({ where: { id }, data }).catch(() => { throw notFound("Report not found"); });
  await audit(req.user!.id, `REPORT_${data.status}`, "SuspiciousReport", id);
  ok(res, {});
}

export async function revocations(req: Request, res: Response) {
  const q = parse(listQuery, req.query);
  const where: Prisma.ProductRevocationWhereInput = { createdAt: dateRange(q) };
  if (q.q) where.unit = { OR: [{ unitUid: contains(q.q) }, { product: { name: contains(q.q) } }] };
  await list(res, q, "revocations", () => prisma.productRevocation.count({ where }),
    (p) => prisma.productRevocation.findMany({ where, ...p, orderBy: { createdAt: q.order }, include: { unit: { include: { product: { select: { name: true } } } } } }),
    (r) => ({ id: r.id, product: r.unit.product.name, unitId: r.unit.unitUid, reason: r.reason, publicReason: r.publicReason, txHash: r.txHash, createdAt: r.createdAt }));
}

export async function auditLogs(req: Request, res: Response) {
  const q = parse(listQuery, req.query);
  const where: Prisma.AuditLogWhereInput = { createdAt: dateRange(q) };
  if (q.q) where.OR = [{ action: contains(q.q) }, { entityType: contains(q.q) }, { actor: { email: contains(q.q) } }];
  await list(res, q, "audit-logs", () => prisma.auditLog.count({ where }),
    (p) => prisma.auditLog.findMany({ where, ...p, orderBy: { createdAt: q.order }, include: { actor: { select: { email: true } } } }),
    (a) => ({ id: a.id, actor: a.actor?.email ?? "system", action: a.action, entity: a.entityType, entityId: a.entityId, details: a.metadata, createdAt: a.createdAt }));
}

export async function settings(_req: Request, res: Response) { ok(res, { thresholds: await getThresholds() }); }
export async function saveSettings(req: Request, res: Response) {
  const value = { ...(await getThresholds()), ...parse(thresholdsSchema, req.body) };
  await prisma.appSetting.upsert({ where: { key: "thresholds" }, create: { key: "thresholds", value }, update: { value } });
  await audit(req.user!.id, "SETTINGS_UPDATED", "AppSetting", "thresholds", value);
  ok(res, { thresholds: value });
}
