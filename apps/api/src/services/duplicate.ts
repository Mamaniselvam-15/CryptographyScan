import type { Risk } from "@cs/shared";
import { prisma } from "../db/prisma";

export const DEFAULT_THRESHOLDS = {
  dedupeSeconds: 15,     // same session + unit inside this window is one scan
  rapidCount: 3,         // MEDIUM: this many scans ...
  rapidMinutes: 10,      // ... within this many minutes
  frequencyCount: 10,    // HIGH: scans in 24 hours
  sessionsMedium: 4,     // distinct sessions in 24 hours
  sessionsHigh: 8,
  platformsMedium: 2,    // different marketplaces ever selected for one unit
  lowSessions: 2,        // LOW: at least this many sessions ...
  lowScans: 3,           // ... and this many scans in total
};
export type Thresholds = typeof DEFAULT_THRESHOLDS;

export async function getThresholds(): Promise<Thresholds> {
  const row = await prisma.appSetting.findUnique({ where: { key: "thresholds" } });
  return { ...DEFAULT_THRESHOLDS, ...((row?.value as Partial<Thresholds>) ?? {}) };
}

export interface ScanPoint { sessionHash: string; platform: string | null; createdAt: Date }

/** Pure rule engine. `scans` includes the current scan. */
export function assess(scans: ScanPoint[], t: Thresholds, opts: { revoked?: boolean; now?: Date } = {}): { risk: Risk; reasons: string[] } | null {
  const now = (opts.now ?? new Date()).getTime();
  const within = (ms: number) => scans.filter((s) => now - s.createdAt.getTime() <= ms);
  const rapid = within(t.rapidMinutes * 60_000).length;
  const day = within(86_400_000);
  const daySessions = new Set(day.map((s) => s.sessionHash)).size;
  const sessions = new Set(scans.map((s) => s.sessionHash)).size;
  const platforms = new Set(scans.map((s) => s.platform).filter((p) => p && p !== "DIRECT")).size;

  const found: { risk: Risk; reason: string }[] = [];
  if (opts.revoked) found.push({ risk: "HIGH", reason: "The code was scanned after the product was revoked" });
  if (day.length >= t.frequencyCount) found.push({ risk: "HIGH", reason: `${day.length} scans in the last 24 hours` });
  if (daySessions >= t.sessionsHigh) found.push({ risk: "HIGH", reason: `Scanned from ${daySessions} separate sessions in 24 hours` });
  else if (daySessions >= t.sessionsMedium) found.push({ risk: "MEDIUM", reason: `Scanned from ${daySessions} separate sessions in 24 hours` });
  if (rapid >= t.rapidCount) found.push({ risk: "MEDIUM", reason: `${rapid} scans within ${t.rapidMinutes} minutes` });
  if (platforms >= t.platformsMedium) found.push({ risk: "MEDIUM", reason: `${platforms} different marketplaces were selected for the same unit` });
  if (!found.length && sessions >= t.lowSessions && scans.length >= t.lowScans)
    found.push({ risk: "LOW", reason: `Repeat scans from ${sessions} sessions` });
  if (!found.length) return null;
  const risk: Risk = found.some((f) => f.risk === "HIGH") ? "HIGH" : found.some((f) => f.risk === "MEDIUM") ? "MEDIUM" : "LOW";
  return { risk, reasons: found.map((f) => f.reason) };
}
