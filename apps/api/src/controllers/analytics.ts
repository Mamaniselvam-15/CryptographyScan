import type { Request, Response } from "express";
import { prisma, Prisma } from "../db/prisma";
import { dateRange, listQuery, ok, parse } from "../utils/http";

/** Admins see everything; manufacturers only their own units. */
async function scope(req: Request) {
  const q = parse(listQuery, req.query);
  const range = dateRange(q);
  if (req.user!.role === "ADMIN") return { range, id: null as string | null };
  const m = await prisma.manufacturer.findUnique({ where: { userId: req.user!.id } });
  return { range, id: m?.id ?? "none" };
}
const scanWhere = (s: Awaited<ReturnType<typeof scope>>): Prisma.ScanHistoryWhereInput =>
  ({ createdAt: s.range, ...(s.id && { unit: { manufacturerId: s.id } }) });

export async function overview(req: Request, res: Response) {
  const s = await scope(req);
  const own = s.id ? { manufacturerId: s.id } : {};
  const unitScope = s.id ? { unit: { manufacturerId: s.id } } : {};
  const [products, units, confirmed, revoked, scans, verified, alerts] = await Promise.all([
    prisma.product.count({ where: own }),
    prisma.productUnit.count({ where: own }),
    prisma.productUnit.count({ where: { ...own, status: "CONFIRMED" } }),
    prisma.productUnit.count({ where: { ...own, status: "REVOKED" } }),
    prisma.scanHistory.count({ where: scanWhere(s) }),
    prisma.scanHistory.count({ where: { ...scanWhere(s), result: "VERIFIED" } }),
    prisma.duplicateAlert.count({ where: { ...unitScope, status: "OPEN", createdAt: s.range } }),
  ]);
  const admin = s.id ? {} : {
    users: await prisma.user.count(),
    pendingApplications: await prisma.manufacturer.count({ where: { status: { in: ["PENDING", "PENDING_AUTHORIZATION"] } } }),
    openReports: await prisma.suspiciousReport.count({ where: { status: "OPEN" } }),
  };
  ok(res, { products, units, confirmed, revoked, scans, verified, alerts, ...admin });
}

const filters = (s: Awaited<ReturnType<typeof scope>>, column: Prisma.Sql, ownColumn: Prisma.Sql) => {
  const parts = [Prisma.sql`TRUE`];
  if (s.range?.gte) parts.push(Prisma.sql`${column} >= ${s.range.gte}`);
  if (s.range?.lte) parts.push(Prisma.sql`${column} <= ${s.range.lte}`);
  if (s.id) parts.push(Prisma.sql`${ownColumn} = ${s.id}`);
  return Prisma.join(parts, " AND ");
};

export async function scans(req: Request, res: Response) {
  const s = await scope(req);
  const where = scanWhere(s);
  const [daily, byStatus, byPlatform, top] = await Promise.all([
    prisma.$queryRaw<{ label: string; value: number }[]>`
      SELECT to_char(s."createdAt", 'YYYY-MM-DD') AS label, count(*)::int AS value
      FROM "ScanHistory" s LEFT JOIN "ProductUnit" u ON u.id = s."unitId"
      WHERE ${filters(s, Prisma.sql`s."createdAt"`, Prisma.sql`u."manufacturerId"`)}
      GROUP BY 1 ORDER BY 1`,
    prisma.scanHistory.groupBy({ by: ["result"], where, _count: true }),
    prisma.scanHistory.groupBy({ by: ["platform"], where, _count: true }),
    prisma.$queryRaw<{ label: string; value: number }[]>`
      SELECT p.name AS label, count(*)::int AS value
      FROM "ScanHistory" s JOIN "ProductUnit" u ON u.id = s."unitId" JOIN "Product" p ON p.id = u."productId"
      WHERE ${filters(s, Prisma.sql`s."createdAt"`, Prisma.sql`u."manufacturerId"`)}
      GROUP BY p.id, p.name ORDER BY 2 DESC LIMIT 5`,
  ]);
  ok(res, {
    daily, top,
    status: byStatus.map((r) => ({ label: r.result, value: r._count })),
    platforms: byPlatform.map((r) => ({ label: r.platform ?? "NOT_SELECTED", value: r._count })),
  });
}

export async function products(req: Request, res: Response) {
  const s = await scope(req);
  const monthly = await prisma.$queryRaw<{ label: string; value: number }[]>`
    SELECT to_char("createdAt", 'YYYY-MM') AS label, count(*)::int AS value FROM "Product"
    WHERE ${filters(s, Prisma.sql`"createdAt"`, Prisma.sql`"manufacturerId"`)} GROUP BY 1 ORDER BY 1`;
  ok(res, { monthly });
}
