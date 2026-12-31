import { z } from "zod";
import { PLATFORMS } from "../types/index";

const text = (max: number) => z.string().trim().min(1, "Required").max(max);
const optional = (max: number) => z.string().trim().max(max).optional().or(z.literal("").transform(() => undefined));
export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), "Invalid date");
const httpsUrl = z.url({ protocol: /^https$/, error: "Enter an https:// URL" }).max(500);
export const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/, "Invalid wallet address");
export const txHash = z.string().regex(/^0x[0-9a-fA-F]{64}$/, "Invalid transaction hash");

export const manufacturerProfileSchema = z.object({
  companyName: text(120),
  registrationNumber: text(60),
  website: httpsUrl.optional().or(z.literal("").transform(() => undefined)),
  businessAddress: text(300),
  contactPhone: text(30),
  description: optional(1000),
});

export const productInfoSchema = z.object({
  name: text(120), brand: text(80), category: text(60), description: text(2000),
  imageUrl: httpsUrl.optional().or(z.literal("").transform(() => undefined)),
  modelNumber: text(60), sku: text(60),
  price: z.coerce.number().nonnegative().max(100_000_000),
  currency: z.string().trim().length(3).transform((s) => s.toUpperCase()),
});
export const manufacturingSchema = z.object({
  batchNumber: text(60),
  manufacturingDate: dateOnly,
  expiryDate: dateOnly.optional().or(z.literal("").transform(() => undefined)),
  location: text(160),
  quantity: z.coerce.number().int().min(1).max(500),
  serialNumber: text(60),
});
export const createProductSchema = productInfoSchema.extend(manufacturingSchema.shape)
  .extend({ idempotencyKey: z.uuid() })
  .refine((v) => !v.expiryDate || v.expiryDate > v.manufacturingDate, { path: ["expiryDate"], message: "Expiry must be after manufacturing date" });
export const updateProductSchema = z.strictObject({
  description: text(2000).optional(), imageUrl: httpsUrl.nullable().optional(),
  price: z.coerce.number().nonnegative().optional(), currency: z.string().length(3).optional(),
});
export const verifySchema = z.object({
  code: z.string().trim().min(1).max(100),
  method: z.enum(["CAMERA", "IMAGE", "MANUAL"]),
  platform: z.enum(PLATFORMS).nullable().optional(),
  sessionKey: z.uuid(),
  requestId: z.uuid(),
});
export const reportSchema = z.object({
  code: z.string().trim().min(1).max(100),
  reason: text(1000),
  platform: z.enum(PLATFORMS).nullable().optional(),
  contactEmail: z.email().optional().or(z.literal("").transform(() => undefined)),
});
