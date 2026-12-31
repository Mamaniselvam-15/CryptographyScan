import { prisma } from "../db/prisma";
import { AppError, forbidden } from "../utils/http";

export async function myManufacturer(userId: string) {
  const m = await prisma.manufacturer.findUnique({ where: { userId }, include: { wallet: true } });
  if (!m) throw new AppError(404, "Complete your company profile first", "NO_PROFILE");
  return m;
}
export async function approvedManufacturer(userId: string) {
  const m = await myManufacturer(userId);
  if (m.status !== "APPROVED" || !m.wallet?.address) throw forbidden("Your manufacturer account and wallet must be approved first");
  return { ...m, walletAddress: m.wallet.address };
}
/** Public-safe view: never returns wallet challenge material. */
export const viewManufacturer = <T extends { wallet: { address: string | null; verifiedAt: Date | null; authorizedAt: Date | null } | null }>(m: T) => ({
  ...m, wallet: m.wallet && { address: m.wallet.address, verifiedAt: m.wallet.verifiedAt, authorizedAt: m.wallet.authorizedAt },
});
