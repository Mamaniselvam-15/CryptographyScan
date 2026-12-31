"use client";
import { useState } from "react";
import { BadgeCheck, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

const BARS = "2113212311213121321123121132112321";

/** Interactive illustration with clearly labelled demonstration data. */
export function Illustration() {
  const [tampered, setTampered] = useState(false);
  return (
    <figure className="rounded-2xl border border-line bg-card p-5 shadow-xl shadow-primary/5">
      <figcaption className="mb-3 flex items-center justify-between text-xs text-muted"><span>Demonstration data</span>
        <span className="flex rounded-lg border border-line p-0.5" role="group" aria-label="Choose an example">
          {([[false, "Intact record"], [true, "Altered record"]] as const).map(([v, t]) => (
            <button key={t} onClick={() => setTampered(v)} aria-pressed={tampered === v} className={cn("cursor-pointer rounded-md px-2 py-1", tampered === v && "bg-soft font-medium text-fg")}>{t}</button>
          ))}
        </span>
      </figcaption>
      <div className="relative rounded-xl bg-white px-5 py-6">
        <div className="flex h-24 justify-center gap-[3px]" aria-hidden>{[...BARS].map((w, i) => <span key={i} className="bg-navy" style={{ width: Number(w) * 2 }} />)}</div>
        <p className="mt-2 text-center font-mono text-xs text-navy">CSDEMO 0000 0000</p>
        <div className="scanline" aria-hidden />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-xs text-muted">Product</dt><dd>Sample water bottle</dd></div>
        <div><dt className="text-xs text-muted">Serial</dt><dd className="font-mono">{tampered ? "DEMO-0009" : "DEMO-0001"}</dd></div>
        <div className="col-span-2"><dt className="text-xs text-muted">Recomputed SHA-256 (illustrative)</dt><dd className={cn("font-mono text-xs break-all", tampered && "text-bad-fg")}>{tampered ? "0x7c1e…a94b differs from the chain record" : "0x3fa9…02d1 matches the chain record"}</dd></div>
      </dl>
      <p aria-live="polite" className={cn("mt-4 flex items-center gap-2 rounded-lg p-3 text-sm font-medium", tampered ? "bg-bad/12 text-bad-fg" : "bg-ok/12 text-ok-fg")}>
        {tampered ? <TriangleAlert className="size-4" /> : <BadgeCheck className="size-4" />}{tampered ? "Authentication failed" : "Verified record"}
      </p>
    </figure>
  );
}
