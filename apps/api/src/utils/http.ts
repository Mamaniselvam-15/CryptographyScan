import type { Request, Response } from "express";
import { z } from "zod";

export class AppError extends Error {
  constructor(public status: number, message: string, public code = "ERROR", public details?: unknown) { super(message); }
}
export const bad = (m: string, code = "BAD_REQUEST") => new AppError(400, m, code);
export const forbidden = (m = "You do not have permission to do that") => new AppError(403, m, "FORBIDDEN");
export const notFound = (m = "Not found") => new AppError(404, m, "NOT_FOUND");
export const conflict = (m: string) => new AppError(409, m, "CONFLICT");

export const ok = (res: Response, data: unknown, status = 200) => res.status(status).json({ success: true, data });
export const param = (req: Request, name: string) => String(req.params[name]);

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const r = schema.safeParse(value ?? {});
  if (!r.success) throw new AppError(422, r.error.issues[0]?.message ?? "Invalid input", "VALIDATION", r.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })));
  return r.data;
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  status: z.string().trim().max(40).optional(),
  sort: z.string().max(40).optional(),
  order: z.enum(["asc", "desc"]).default("desc"),
  from: day.optional(),
  to: day.optional(),
  format: z.enum(["json", "csv"]).default("json"),
});
export type ListQuery = z.output<typeof listQuery>;

export const dateRange = (q: { from?: string; to?: string }) =>
  q.from || q.to
    ? { gte: q.from ? new Date(`${q.from}T00:00:00.000Z`) : undefined, lte: q.to ? new Date(`${q.to}T23:59:59.999Z`) : undefined }
    : undefined;

/** Ignore unknown status / sort values instead of passing them to the database. */
export const oneOf = <T extends string>(v: string | undefined, allowed: readonly T[]): T | undefined =>
  allowed.includes(v as T) ? (v as T) : undefined;

export function csv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cell = (v: unknown) => {
    let s = v == null ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // blocks spreadsheet formula injection
    return `"${s.replaceAll('"', '""')}"`;
  };
  const head = Object.keys(rows[0]!);
  return [head.map(cell).join(","), ...rows.map((r) => head.map((h) => cell(r[h])).join(","))].join("\r\n");
}

/** Shared pagination + CSV export for every list endpoint. */
export async function list<T>(
  res: Response, q: ListQuery, name: string,
  count: () => Promise<number>,
  find: (p: { skip: number; take: number }) => Promise<T[]>,
  row: (item: T) => Record<string, unknown>,
) {
  if (q.format === "csv") {
    const items = await find({ skip: 0, take: 5000 });
    res.type("text/csv").attachment(`${name}.csv`).send(csv(items.map(row)));
    return;
  }
  const [total, items] = await Promise.all([count(), find({ skip: (q.page - 1) * q.pageSize, take: q.pageSize })]);
  ok(res, { items: items.map(row), total, page: q.page, pageSize: q.pageSize });
}
