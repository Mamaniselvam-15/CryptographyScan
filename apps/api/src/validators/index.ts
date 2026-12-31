import { z } from "zod";
import { address, txHash } from "@cs/shared";
export * from "@cs/shared";

export const walletChallengeSchema = z.object({ address });
export const walletVerifySchema = z.object({ signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/, "Invalid signature") });
export const registerConfirmSchema = z.object({ txHash, unitIds: z.array(z.string().max(40)).min(1).max(50).refine((a) => new Set(a).size === a.length, "Duplicate units") });
export const revokeSchema = z.object({
  unitId: z.string().max(40), reason: z.string().trim().min(5, "Give a reason of at least 5 characters").max(500),
  publicReason: z.string().trim().max(300).optional(), txHash: txHash.optional(),
});
export const manufacturerActionSchema = z.object({
  action: z.enum(["approve", "reject", "suspend", "sync"]), reason: z.string().trim().max(300).optional(), txHash: txHash.optional(),
});
export const reviewSchema = z.object({ status: z.enum(["OPEN", "RESOLVED", "DISMISSED"]), note: z.string().trim().max(500).optional() });
export const userUpdateSchema = z.strictObject({ disabled: z.boolean() });
const n = z.coerce.number().int().min(1).max(1000);
export const thresholdsSchema = z.strictObject({
  dedupeSeconds: n, rapidCount: n, rapidMinutes: n, frequencyCount: n, sessionsMedium: n, sessionsHigh: n, platformsMedium: n, lowSessions: n, lowScans: n,
}).partial();
