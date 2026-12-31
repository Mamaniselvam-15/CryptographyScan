"use client";
import { useApi } from "@/hooks/use-api";

/** Live counts from the database; renders nothing if there is no data yet. */
export function Stats() {
  const { data } = useApi<{ manufacturers: number; units: number; scans: number }>("/stats");
  if (!data || !(data.manufacturers || data.units || data.scans)) return null;
  return (
    <dl className="mx-auto mt-12 grid max-w-6xl grid-cols-3 gap-4 border-y border-line px-4 py-6 text-center">
      {([["Approved manufacturers", data.manufacturers], ["Units on chain", data.units], ["Verification scans", data.scans]] as const).map(([k, v]) => (
        <div key={k}><dd className="text-2xl font-semibold tabular-nums">{v.toLocaleString("en-IN")}</dd><dt className="text-xs text-muted">{k}</dt></div>
      ))}
    </dl>
  );
}
