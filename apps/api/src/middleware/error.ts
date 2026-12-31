import type { NextFunction, Request, Response } from "express";
import { Prisma } from "../db/prisma";
import { AppError } from "../utils/http";

export const isDbDown = (e: unknown) =>
  e instanceof Prisma.PrismaClientInitializationError ||
  (e instanceof Prisma.PrismaClientKnownRequestError && /^(P1\d{3}|P2024|ECONNREFUSED|ETIMEDOUT)$/.test(e.code)) ||
  /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|Connection terminated|timeout exceeded when trying to connect/i.test(String((e as Error)?.message));

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  let status = 500, code = "INTERNAL", message = "Something went wrong", details: unknown;
  if (err instanceof AppError) ({ status, code, message, details } = err);
  else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") { status = 409; code = "CONFLICT"; message = "A record with these details already exists"; }
  else if (isDbDown(err)) { status = 503; code = "DB_UNAVAILABLE"; message = "The database is temporarily unavailable. Please try again."; }
  else if (typeof (err as { status?: number }).status === "number" && (err as { status: number }).status < 500) {
    status = (err as { status: number }).status; code = "BAD_REQUEST"; message = status === 413 ? "Request is too large" : "Invalid request";
  }
  if (status >= 500) req.log?.error({ err }, message);
  res.status(status).json({ success: false, error: { code, message, details } });
}
