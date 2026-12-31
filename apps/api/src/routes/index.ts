import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import * as manufacturer from "../controllers/manufacturer";
import * as product from "../controllers/product";
import * as open from "../controllers/public";
import * as analytics from "../controllers/analytics";
import * as admin from "../controllers/admin";
import { requireRole } from "../middleware/auth";
import { prisma } from "../db/prisma";
import { env } from "../config/env";

const limit = (max: number) => rateLimit({
  windowMs: 60_000, limit: max, standardHeaders: "draft-8", legacyHeaders: false, skip: () => env.NODE_ENV === "test",
  message: { success: false, error: { code: "RATE_LIMITED", message: "Too many requests. Please wait a minute." } },
});

export const router = Router();
const signedIn = requireRole();
const maker = requireRole("MANUFACTURER");
const staff = requireRole("MANUFACTURER", "ADMIN");
const adminOnly = requireRole("ADMIN");

router.get("/health", async (_req, res) => {
  const database = await prisma.$queryRaw`SELECT 1`.then(() => "up", () => "down");
  res.status(database === "up" ? 200 : 503).json({ success: database === "up", data: { status: database === "up" ? "ok" : "degraded", database } });
});
router.use(limit(300));

router.post("/manufacturers/apply", signedIn, requireRole("CUSTOMER", "MANUFACTURER"), manufacturer.apply);
router.get("/manufacturers/me", signedIn, manufacturer.me);
router.patch("/manufacturers/me", maker, manufacturer.update);
router.post("/wallet/challenge", maker, limit(20), manufacturer.challenge);
router.post("/wallet/verify", maker, limit(20), manufacturer.verifyWallet);

router.post("/products", maker, product.create);
router.get("/products", staff, product.index);
router.get("/products/:id", staff, product.show);
router.get("/products/:id/labels", staff, product.labels);
router.patch("/products/:id", staff, product.update);
router.post("/products/:id/register", maker, product.register);
router.post("/products/:id/confirm", maker, product.confirm);
router.post("/products/:id/revoke", staff, product.revoke);

router.post("/verify", limit(40), open.verify);
router.get("/scans/history", signedIn, open.scanHistory);
router.post("/reports", limit(5), open.report);
router.get("/stats", open.publicStats);
router.get("/notifications", signedIn, open.notifications);
router.patch("/notifications/read", signedIn, open.readNotifications);

router.get("/blockchain/status", open.status);
router.get("/blockchain/transactions", staff, open.transactions);
router.get("/blockchain/records/:unitId", limit(60), open.record);

router.get("/analytics/overview", staff, analytics.overview);
router.get("/analytics/scans", staff, analytics.scans);
router.get("/analytics/products", staff, analytics.products);

router.get("/alerts", staff, admin.alerts); // manufacturers see their own units only
router.get("/admin/users", adminOnly, admin.users);
router.patch("/admin/users/:id", adminOnly, admin.updateUser);
router.get("/admin/manufacturers", adminOnly, admin.manufacturers);
router.patch("/admin/manufacturers/:id", adminOnly, admin.updateManufacturer);
router.get("/admin/alerts", adminOnly, admin.alerts);
router.patch("/admin/alerts/:id", adminOnly, admin.updateAlert);
router.get("/admin/reports", adminOnly, admin.reports);
router.patch("/admin/reports/:id", adminOnly, admin.updateReport);
router.get("/admin/revocations", adminOnly, admin.revocations);
router.get("/admin/audit-logs", adminOnly, admin.auditLogs);
router.get("/admin/settings", adminOnly, admin.settings);
router.put("/admin/settings", adminOnly, admin.saveSettings);
