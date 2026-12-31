export const PLATFORMS = ["AMAZON", "FLIPKART", "MYNTRA", "OTHER_MARKETPLACE", "DIRECT"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_LABELS: Record<Platform, string> = {
  AMAZON: "Amazon", FLIPKART: "Flipkart", MYNTRA: "Myntra", OTHER_MARKETPLACE: "Other Marketplace", DIRECT: "Direct Purchase",
};
export type Role = "ADMIN" | "MANUFACTURER" | "CUSTOMER";
export type VerifyStatus = "VERIFIED" | "DUPLICATE" | "FAILED" | "REVOKED" | "UNAVAILABLE" | "PENDING";
export type Risk = "LOW" | "MEDIUM" | "HIGH";
export interface VerifyResult {
  status: VerifyStatus;
  message: string;
  reason?: string;
  code: string;
  expired?: boolean;
  product?: {
    name: string; brand: string; imageUrl: string | null; productId: string; unitId: string; serialNumber: string;
    manufacturer: string; batchNumber: string; manufacturingDate: string; expiryDate: string | null; category: string;
  };
  chain?: {
    network: string; chainId: number; contractAddress: string; productHash: string; transactionHash: string | null;
    registeredAt: string | null; confirmed: boolean; explorerUrl: string | null;
  };
  duplicate?: { scanCount: number; previousScanAt: string | null; risk: Risk; reasons: string[] };
  revocation?: { revokedAt: string; reason: string | null };
}
