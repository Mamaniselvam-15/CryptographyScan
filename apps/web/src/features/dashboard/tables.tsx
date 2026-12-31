"use client";
/* Record lists shared by the manufacturer and admin dashboards. */
import Link from "next/link";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { DataTable, type Column, type Row } from "@/components/data-table";
import { Badge, Button, Field, Modal, Mono, PageHeader, Textarea } from "@/components/ui";
import { api } from "@/services/api";
import { fmtDateTime, label, shorten } from "@/lib/utils";

const date = (key: string, text: string): Column => ({ key, label: text, render: (r) => fmtDateTime(r[key]) });
const badge = (key: string, text: string): Column => ({ key, label: text, render: (r) => <Badge value={r[key]} /> });
const mono = (key: string, text: string): Column => ({ key, label: text, render: (r) => <Mono>{String(r[key] ?? "-")}</Mono> });

export function Details({ row }: { row: Row }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>View details</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Record details">
        <dl className="space-y-2 text-sm">{Object.entries(row).map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{label(k.replace(/([A-Z])/g, " $1"))}</dt><dd className="break-words">{v == null || v === "" ? "-" : typeof v === "object" ? <Mono>{JSON.stringify(v)}</Mono> : String(v)}</dd></div>)}</dl>
      </Modal>
    </>
  );
}

export const Products = ({ base }: { base: string }) => (
  <>
    <PageHeader title={base === "/admin" ? "Product Management" : "My Products"} text="Open a product to see its serialized units, hashes, labels and revocation.">
      {base === "/dashboard" && <Button asChild><Link href="/dashboard/register">Register Product</Link></Button>}
    </PageHeader>
    <DataTable path="/products" empty="No products registered yet" statuses={["DRAFT", "PENDING", "CONFIRMED", "REVOKED"]}
      columns={[{ key: "name", label: "Product", sort: true }, { key: "brand", label: "Brand", sort: true }, mono("productId", "Product ID"), { key: "batch", label: "Batch" }, { key: "units", label: "Units" }, { key: "confirmed", label: "On chain" }, { key: "revoked", label: "Revoked" }, { ...date("createdAt", "Created"), sort: true }]}
      actions={(r) => <Button asChild variant="outline" size="sm"><Link href={`${base}/products/${r.id}`}>Open</Link></Button>} />
  </>
);

export const Scans = ({ title }: { title: string }) => (
  <>
    <PageHeader title={title} text="Every verification attempt, without customer identities." />
    <DataTable path="/scans/history" empty="No scans yet" statuses={["VERIFIED", "DUPLICATE", "FAILED", "REVOKED", "PENDING", "UNAVAILABLE"]}
      columns={[mono("code", "Code"), { key: "product", label: "Product" }, { key: "serialNumber", label: "Serial" }, badge("result", "Result"), { key: "method", label: "Method", render: (r) => label(r.method) }, { key: "platform", label: "Platform", render: (r) => (r.platform ? label(r.platform) : "Skipped") }, date("createdAt", "Time")]}
      actions={(r) => <Details row={r} />} />
  </>
);

function Review({ row, url, reload }: { row: Row; url: string; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const save = async (status: string) => {
    try { await api(`${url}/${row.id}`, { method: "PATCH", body: { status, note } }); toast.success(`Marked ${status.toLowerCase()}`); setOpen(false); reload(); }
    catch (e) { toast.error((e as Error).message); }
  };
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>Review</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Review" description={String(row.reasons ?? row.reason)}>
        <Field label="Note (optional)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        <div className="mt-4 flex justify-end gap-2">
          {row.status !== "OPEN" && <Button variant="outline" onClick={() => void save("OPEN")}>Reopen</Button>}
          <Button variant="outline" onClick={() => void save("DISMISSED")}>Dismiss</Button>
          <Button onClick={() => void save("RESOLVED")}>Resolve</Button>
        </div>
      </Modal>
    </>
  );
}

export const Alerts = ({ admin }: { admin?: boolean }) => (
  <>
    <PageHeader title="Duplicate Alerts" text="Rule-based warnings about unusual scan activity. An alert is a reason to check, not proof of a fake." />
    <DataTable path={admin ? "/admin/alerts" : "/alerts"} empty="No alerts" statuses={["OPEN", "RESOLVED", "DISMISSED"]}
      columns={[{ key: "product", label: "Product" }, { key: "serialNumber", label: "Serial" }, badge("risk", "Risk"), { key: "reasons", label: "Reasons" }, { key: "scanCount", label: "Scans" }, badge("status", "Status"), date("updatedAt", "Updated")]}
      actions={(r, reload) => <><Details row={r} />{admin && <Review row={r} url="/admin/alerts" reload={reload} />}</>} />
  </>
);

export const Reports = () => (
  <>
    <PageHeader title="Suspicious Reports" text="Reports sent by people who verified a code." />
    <DataTable path="/admin/reports" empty="No reports" statuses={["OPEN", "RESOLVED", "DISMISSED"]}
      columns={[mono("code", "Code"), { key: "reason", label: "Report" }, { key: "platform", label: "Platform", render: (r) => (r.platform ? label(r.platform) : "-") }, badge("status", "Status"), date("createdAt", "Received")]}
      actions={(r, reload) => <><Details row={r} /><Review row={r} url="/admin/reports" reload={reload} /></>} />
  </>
);

export const Transactions = ({ title }: { title: string }) => (
  <>
    <PageHeader title={title} text="Transactions the server has checked against the chain." />
    <DataTable path="/blockchain/transactions" empty="No transactions yet" statuses={["PENDING", "CONFIRMED", "FAILED"]}
      columns={[{ key: "hash", label: "Transaction", render: (r) => r.explorerUrl ? <a className="inline-flex items-center gap-1 text-link underline" href={String(r.explorerUrl)} target="_blank" rel="noreferrer"><Mono>{shorten(String(r.hash))}</Mono><ExternalLink className="size-3" /></a> : <Mono>{shorten(String(r.hash))}</Mono> },
        { key: "type", label: "Type", render: (r) => label(r.type) }, badge("status", "Status"), { key: "units", label: "Units" }, { key: "block", label: "Block" }, { key: "chainId", label: "Network", render: (r) => (r.chainId === 11155111 ? "Sepolia" : "Local Hardhat") }, date("createdAt", "Submitted")]}
      actions={(r) => <Details row={r} />} />
  </>
);

export const Revocations = () => (
  <>
    <PageHeader title="Revoked Products" text="To revoke a unit, open its product in Product Management." />
    <DataTable path="/admin/revocations" empty="Nothing has been revoked"
      columns={[{ key: "product", label: "Product" }, mono("unitId", "Unit"), { key: "reason", label: "Internal reason" }, { key: "publicReason", label: "Public reason" }, date("createdAt", "Revoked")]}
      actions={(r) => <Details row={r} />} />
  </>
);

export const AuditLogs = () => (
  <>
    <PageHeader title="Audit Logs" text="Activity timeline of security-relevant actions." />
    <DataTable path="/admin/audit-logs" empty="No activity yet" columns={[date("createdAt", "Time"), { key: "actor", label: "Actor" }, { key: "action", label: "Action", render: (r) => label(r.action) }, { key: "entity", label: "Entity" }]} actions={(r) => <Details row={r} />} />
  </>
);
