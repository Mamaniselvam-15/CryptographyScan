"use client";
import { useState } from "react";
import { motion } from "framer-motion";
import { BadgeCheck, Ban, Clock, ExternalLink, ShieldX, TriangleAlert, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { PLATFORMS, PLATFORM_LABELS, type Platform, type VerifyResult } from "@cs/shared";
import { Button, Card, Field, Input, Modal, Mono, Select, Textarea } from "@/components/ui";
import { api } from "@/services/api";
import { cn, fmtDate, fmtDateTime } from "@/lib/utils";

const LOOK = {
  VERIFIED: { title: "Verified record", icon: BadgeCheck, box: "border-ok/50 bg-ok/10", fg: "text-ok-fg", action: "Also check the packaging and seller. A barcode can be copied." },
  DUPLICATE: { title: "Duplicate alert", icon: TriangleAlert, box: "border-warn/60 bg-warn/10", fg: "text-warn-fg", action: "Compare the serial number on the item, check the seller, and report it if something looks wrong." },
  FAILED: { title: "Authentication failed", icon: ShieldX, box: "border-bad/50 bg-bad/10", fg: "text-bad-fg", action: "Check the code for typing errors. If it is correct, do not rely on this item and contact the seller." },
  REVOKED: { title: "Revoked product", icon: Ban, box: "border-bad/50 bg-bad/10", fg: "text-bad-fg", action: "Do not use the product. Contact the seller or manufacturer about a return." },
  PENDING: { title: "Registration pending", icon: Clock, box: "border-primary/40 bg-primary/10", fg: "text-link", action: "Scan again in a few minutes." },
  UNAVAILABLE: { title: "Verification unavailable", icon: WifiOff, box: "border-line bg-soft", fg: "text-muted", action: "Retry shortly. This says nothing about whether the product is genuine." },
} as const;

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div><dt className="text-xs text-muted">{k}</dt><dd className="text-sm">{children}</dd></div>;

export function ResultView({ result: r, platform, onRetry, onAgain }: { result: VerifyResult; platform: Platform | null; onRetry: () => void; onAgain: () => void }) {
  const look = LOOK[r.status];
  const Icon = look.icon;
  const [reporting, setReporting] = useState(false);
  const [sending, setSending] = useState(false);
  const p = r.product, c = r.chain;

  async function report(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSending(true);
    try {
      await api("/reports", { method: "POST", body: { code: r.code, reason: f.reason, contactEmail: f.contactEmail, platform: f.platform || null } });
      toast.success("Report sent. Thank you."); setReporting(false);
    } catch (err) { toast.error((err as Error).message); }
    finally { setSending(false); }
  }

  return (
    <div className="space-y-4" data-testid="result" data-status={r.status}>
      <motion.div role="status" initial={{ scale: 0.96 }} animate={{ scale: 1 }} className={cn("rounded-2xl border-2 p-6 text-center", look.box)}>
        <motion.div initial={{ scale: r.status === "VERIFIED" ? 0.4 : 1 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 220, damping: 14 }} className="mx-auto w-fit"><Icon className={cn("size-14", look.fg)} aria-hidden /></motion.div>
        <h2 className={cn("mt-3 text-2xl font-semibold", look.fg)}>{look.title}</h2>
        <p className="mt-2">{r.message}</p>
        {r.reason && <p className="mt-2 text-sm font-medium">{r.reason}</p>}
        <Mono className="mt-3 block text-muted">Code: {r.code}</Mono>
      </motion.div>

      {r.expired && <div role="alert" className="flex gap-3 rounded-xl border border-warn/60 bg-warn/10 p-4 text-sm"><TriangleAlert className="size-5 shrink-0 text-warn-fg" aria-hidden /><span><strong>Expired product.</strong> The registered expiry date was {fmtDate(p?.expiryDate)}.</span></div>}

      {r.duplicate && (
        <Card><h3 className="font-semibold">Why you are seeing this</h3>
          <ul className="mt-2 list-disc pl-5 text-sm">{r.duplicate.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
          <dl className="mt-3 grid grid-cols-3 gap-3"><Row k="Total scans">{r.duplicate.scanCount}</Row><Row k="Previous scan">{fmtDateTime(r.duplicate.previousScanAt)}</Row><Row k="Risk level">{r.duplicate.risk.toLowerCase()}</Row></dl>
        </Card>
      )}
      {r.revocation && <Card><dl className="grid gap-3 sm:grid-cols-3"><Row k="Revocation status">Revoked</Row><Row k="Revocation date">{fmtDateTime(r.revocation.revokedAt)}</Row><Row k="Public reason">{r.revocation.reason || "Not provided"}</Row></dl></Card>}

      <Card className="text-sm"><strong>What to do:</strong> {look.action}</Card>

      {p && (
        <Card>
          <div className="flex gap-4">
            {p.imageUrl && <img src={p.imageUrl} alt={p.name} className="size-24 rounded-lg border border-line object-cover" referrerPolicy="no-referrer" />}
            <div><h3 className="text-lg font-semibold">{p.name}</h3><p className="text-sm text-muted">{p.brand} · {p.category}</p></div>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <Row k="Product ID"><Mono>{p.productId}</Mono></Row><Row k="Unit ID"><Mono>{p.unitId}</Mono></Row>
            <Row k="Serial number"><Mono>{p.serialNumber}</Mono></Row><Row k="Manufacturer">{p.manufacturer}</Row>
            <Row k="Batch number">{p.batchNumber}</Row><Row k="Manufacturing date">{fmtDate(p.manufacturingDate)}</Row>
            {p.expiryDate && <Row k="Expiry date">{fmtDate(p.expiryDate)}</Row>}
          </dl>
        </Card>
      )}
      {c && (
        <Card>
          <h3 className="font-semibold">Blockchain evidence</h3>
          <dl className="mt-3 space-y-3">
            <Row k="Network">{c.network}</Row>
            <Row k="Confirmation status">{c.confirmed ? "Confirmed" : "Pending"}</Row>
            <Row k="Registration timestamp">{fmtDateTime(c.registeredAt)}</Row>
            <Row k="SHA-256 hash"><Mono>{c.productHash}</Mono></Row>
            <Row k="Transaction hash"><Mono>{c.transactionHash ?? "Not recorded (recovered from contract state)"}</Mono></Row>
            <Row k="Smart contract address"><Mono>{c.contractAddress}</Mono></Row>
          </dl>
          {c.explorerUrl && <Button asChild variant="outline" className="mt-4"><a href={c.explorerUrl} target="_blank" rel="noreferrer">View on Sepolia Etherscan<ExternalLink className="size-4" /></a></Button>}
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        {(r.status === "UNAVAILABLE" || r.status === "PENDING") && <Button onClick={onRetry}>Retry</Button>}
        <Button variant={r.status === "UNAVAILABLE" || r.status === "PENDING" ? "outline" : "default"} onClick={onAgain}>Scan another product</Button>
        {r.status !== "UNAVAILABLE" && <Button variant="outline" onClick={() => setReporting(true)}>Report suspicious product</Button>}
      </div>

      <Modal open={reporting} onClose={() => setReporting(false)} title="Report suspicious product" description={`Code ${r.code}`}>
        <form onSubmit={report} className="space-y-3">
          <Field label="What looks wrong?"><Textarea name="reason" required maxLength={1000} /></Field>
          <Field label="Where was it bought? (optional)"><Select name="platform" defaultValue={platform ?? ""}><option value="">Not stated</option>{PLATFORMS.map((x) => <option key={x} value={x}>{PLATFORM_LABELS[x]}</option>)}</Select></Field>
          <Field label="Your email (optional)"><Input name="contactEmail" type="email" /></Field>
          <Button type="submit" loading={sending} className="w-full">Send report</Button>
        </form>
      </Modal>
    </div>
  );
}
