import type { NextFunction, Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import type { Role } from "@cs/shared";
import { auth } from "../services/auth";
import { AppError, forbidden } from "../utils/http";
import { env } from "../config/env";

export interface SessionUser { id: string; name: string; email: string; role: Role }
declare module "express-serve-static-core" { interface Request { user?: SessionUser } }

export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const s = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  const u = s?.user as (SessionUser & { disabled?: boolean }) | undefined;
  if (u && !u.disabled) req.user = { id: u.id, name: u.name, email: u.email, role: u.role };
  next();
}

export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user) throw new AppError(401, "Please sign in to continue", "UNAUTHENTICATED");
  if (roles.length && !roles.includes(req.user.role)) throw forbidden();
  next();
};

/** CSRF defence: browsers always send Origin on cross-site writes, so it must match the frontend. */
export function csrf(req: Request, _res: Response, next: NextFunction) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin ? origin !== env.FRONTEND_URL : Boolean(req.headers.cookie)) throw forbidden("Request origin is not allowed");
  next();
}
