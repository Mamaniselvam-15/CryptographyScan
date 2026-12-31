import type { Request, Response } from "express";
import { prisma, type Prisma } from "../db/prisma";
import { createProductSchema, registerConfirmSchema, revokeSchema, updateProductSchema } from "../validators";
import { confirmRegistration, createProduct, ownedProduct, registrationPlan, revokeUnit } from "../services/product";
import { audit } from "../services/audit";
import { dateRange, list, listQuery, ok, oneOf, param, parse } from "../utils/http";

export async function create(req: Request, res: Response) {
  const { product, created } = await createProduct(req.user!, parse(createProductSchema, req.body));
  ok(res, product, created ? 201 : 200);
}

export async function index(req: Request, res: Response) {
  const q = parse(listQuery, req.query);
  const where: Prisma.ProductWhereInput = { createdAt: dateRange(q) };
  if (req.user!.role !== "ADMIN") where.manufacturer = { userId: req.user!.id };
  if (q.q) where.OR = ["name", "brand", "sku", "productUid"].map((f) => ({ [f]: { contains: q.q, mode: "insensitive" } }));
  const unitStatus = oneOf(q.status, ["DRAFT", "PENDING", "CONFIRMED", "REVOKED"] as const);
  if (unitStatus) where.units = { some: { status: unitStatus } };
  const sort = oneOf(q.sort, ["name", "brand", "createdAt"] as const) ?? "createdAt";
  await list(res, q, "products", () => prisma.product.count({ where }),
    (p) => prisma.product.findMany({ where, ...p, orderBy: { [sort]: q.order }, include: { manufacturer: { select: { companyName: true } }, units: { select: { status: true } }, batches: { select: { batchNumber: true } } } }),
    ({ units, manufacturer, batches, ...p }) => ({
      id: p.id, productId: p.productUid, name: p.name, brand: p.brand, category: p.category, sku: p.sku,
      manufacturer: manufacturer.companyName, batch: batches.map((b) => b.batchNumber).join(", "),
      units: units.length, confirmed: units.filter((u) => u.status === "CONFIRMED").length,
      revoked: units.filter((u) => u.status === "REVOKED").length, createdAt: p.createdAt,
    }));
}

export async function show(req: Request, res: Response) {
  const p = await ownedProduct(req.user!, param(req, "id"));
  const q = parse(listQuery, req.query);
  const where: Prisma.ProductUnitWhereInput = { productId: p.id };
  if (q.q) where.OR = [{ serialNumber: { contains: q.q, mode: "insensitive" } }, { unitUid: { contains: q.q.toUpperCase() } }, { barcode: { value: q.q.toUpperCase() } }];
  const include = { barcode: true, registrationTx: { select: { hash: true } }, revocation: true, _count: { select: { scans: true } } } as const;
  const [batches, total, units, manufacturer] = await Promise.all([
    prisma.batch.findMany({ where: { productId: p.id } }),
    prisma.productUnit.count({ where }),
    prisma.productUnit.findMany({ where, include, orderBy: { serialNumber: "asc" }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    prisma.manufacturer.findUniqueOrThrow({ where: { id: p.manufacturerId }, select: { companyName: true } }),
  ]);
  ok(res, {
    ...p, manufacturerName: manufacturer.companyName, batches, total, page: q.page, pageSize: q.pageSize,
    units: units.map((u) => ({
      id: u.id, unitId: u.unitUid, serialNumber: u.serialNumber, status: u.status, productHash: u.productHash, digest: u.unitDigest,
      barcode: u.barcode!.value, chainId: u.chainId, contractAddress: u.contractAddress,
      txHash: u.registrationTx?.hash ?? null, scans: u._count.scans, revocation: u.revocation,
    })),
  });
}

export async function labels(req: Request, res: Response) {
  const p = await ownedProduct(req.user!, param(req, "id"));
  const units = await prisma.productUnit.findMany({ where: { productId: p.id }, include: { barcode: true }, orderBy: { serialNumber: "asc" } });
  ok(res, units.map((u) => ({ value: u.barcode!.value, serialNumber: u.serialNumber, name: p.name, brand: p.brand, status: u.status })));
}

export async function update(req: Request, res: Response) {
  const data = parse(updateProductSchema, req.body); // strict: registered (hashed) fields are rejected
  const p = await ownedProduct(req.user!, param(req, "id"));
  const saved = await prisma.product.update({ where: { id: p.id }, data });
  await audit(req.user!.id, "PRODUCT_UPDATED", "Product", p.id, { fields: Object.keys(data) });
  ok(res, saved);
}

export async function register(req: Request, res: Response) {
  ok(res, await registrationPlan(req.user!, param(req, "id")));
}
export async function confirm(req: Request, res: Response) {
  const { txHash, unitIds } = parse(registerConfirmSchema, req.body);
  const r = await confirmRegistration(req.user!, param(req, "id"), txHash, unitIds);
  ok(res, r, r.status === "PENDING" ? 202 : 200);
}
export async function revoke(req: Request, res: Response) {
  const r = await revokeUnit(req.user!, param(req, "id"), parse(revokeSchema, req.body));
  ok(res, r, r.status === "PENDING" ? 202 : 200);
}
