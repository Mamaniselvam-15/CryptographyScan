"use client";
import Link from "next/link";
import { useState } from "react";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { Barcode, BarcodeDownloads } from "@/components/barcode";
import { Badge, Button, Card, ErrorState, Field, Input, Loading, Modal, Mono, PageHeader, Textarea } from "@/components/ui";
import { useApi } from "@/hooks/use-api";
import { api } from "@/services/api";
import { registry, transact, walletError } from "@/lib/wallet";
import { useSession } from "@/lib/auth-client";
import { fmtDate } from "@/lib/utils";
import { RegisterOnChain } from "./register-chain";

interface Unit { id: string; unitId: string; serialNumber: string; status: string; productHash: string; digest: string; barcode: string; chainId: number | null; contractAddress: string | null; txHash: string | null; scans: number; revocation: { reason: string } | null }
export interface ProductDetail {
  id: string; productUid: string; name: string; brand: string; category: string; description: string; imageUrl: string | null; modelNumber: string; sku: string; price: string; currency: string; manufacturerName: string;
  batches: { id: string; batchNumber: string; manufacturingDate: string; expiryDate: string | null; location: string; quantity: number }[];
  units: Unit[]; total: number; page: number; pageSize: number;
}

export function ProductView({ id, base }: { id: string; base: string }) {
  const [page, setPage] = useState(1);
  const { data: p, error, reload } = useApi<ProductDetail>(`/products/${id}?page=${page}&pageSize=10`);
  const role = (useSession().data?.user as { role?: string } | undefined)?.role;
  const [revoking, setRevoking] = useState<Unit | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!p) return <Loading />;
  const hasDraft = p.units.some((u) => u.status === "DRAFT" || u.status === "PENDING") || p.total > p.units.length;

  async function revoke(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const unit = revoking!;
    setBusy(true);
    try {
      let txHash: string | undefined;
      if (unit.status === "CONFIRMED") {
        const contract = await registry(unit.chainId!, unit.contractAddress!);
        const tx = await transact(contract, "revokeProduct", [unit.digest]);
        toast.info("Revocation sent. Waiting for confirmation…");
        await tx.wait();
        txHash = tx.hash;
      }
      let status = "PENDING";
      for (let i = 0; i < 40 && status === "PENDING"; i++) {
        ({ status } = await api<{ status: string }>(`/products/${id}/revoke`, { method: "POST", body: { unitId: unit.unitId, reason: f.reason, publicReason: f.publicReason, txHash } }));
        if (status === "PENDING") await new Promise((r) => setTimeout(r, 4000));
      }
      if (status === "PENDING") toast.warning("Still waiting for confirmations. Submit again later.");
      else toast.success("Unit revoked");
      setRevoking(null); reload();
    } catch (err) { toast.error(walletError(err)); }
    finally { setBusy(false); }
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    try {
      await api(`/products/${id}`, { method: "PATCH", body: { description: f.description, imageUrl: f.imageUrl || null, price: Number(f.price) } });
      toast.success("Display details updated"); setEditing(false); reload();
    } catch (err) { toast.error((err as Error).message); }
  }

  return (
    <div className="space-y-5">
      <PageHeader title={p.name} text={`${p.brand} · ${p.category} · ${p.manufacturerName}`}>
        <Button variant="outline" onClick={() => setEditing(true)}>Edit display details</Button>
        <Button asChild variant="outline"><Link href={`${base}/${base === "/dashboard" ? "barcodes" : "products"}${base === "/dashboard" ? `?product=${p.id}` : ""}`}>{base === "/dashboard" ? "Print labels" : "All products"}</Link></Button>
      </PageHeader>
      <Card>
        <p className="text-sm">{p.description}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {[["Product ID", p.productUid], ["SKU", p.sku], ["Model", p.modelNumber], ["Price", `${p.currency} ${p.price}`], ...p.batches.flatMap((b) => [["Batch", b.batchNumber], ["Manufactured", fmtDate(b.manufacturingDate)], ["Expires", fmtDate(b.expiryDate)], ["Location", b.location]])].map(([k, v], i) => <div key={i}><dt className="text-xs text-muted">{k}</dt><dd className="break-words">{v}</dd></div>)}
        </dl>
      </Card>
      {hasDraft && role === "MANUFACTURER" && <RegisterOnChain productId={p.id} onDone={reload} />}
      <h2 className="text-lg font-semibold">Serialized units ({p.total})</h2>
      <ul className="space-y-3">
        {p.units.map((u) => (
          <li key={u.id}>
            <Card className="grid gap-4 md:grid-cols-[1fr_auto]">
              <div className="min-w-0 space-y-1.5 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-medium">{u.serialNumber}<Badge value={u.status} /><span className="text-xs text-muted">{u.scans} scans</span></p>
                <p><span className="text-muted">Unit ID </span><Mono>{u.unitId}</Mono></p>
                <p><span className="text-muted">SHA-256 </span><Mono>{u.productHash}</Mono></p>
                {u.txHash && <p><span className="text-muted">Transaction </span>{u.chainId === 11155111 ? <a className="text-link underline" target="_blank" rel="noreferrer" href={`https://sepolia.etherscan.io/tx/${u.txHash}`}><Mono>{u.txHash}</Mono></a> : <Mono>{u.txHash} (local chain)</Mono>}</p>}
                {u.revocation && <p className="text-bad-fg">Revoked: {u.revocation.reason}</p>}
                {(u.status === "CONFIRMED" || u.status === "DRAFT") && <Button size="sm" variant="outline" onClick={() => setRevoking(u)}>Revoke unit</Button>}
              </div>
              <div className="space-y-2"><div className="overflow-x-auto rounded-lg bg-white"><Barcode value={u.barcode} className="mx-auto max-w-72" /></div><BarcodeDownloads value={u.barcode} /></div>
            </Card>
          </li>
        ))}
      </ul>
      {p.total > p.pageSize && <div className="flex items-center gap-2 text-sm"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>Page {page} of {Math.ceil(p.total / p.pageSize)}<Button size="sm" variant="outline" disabled={page * p.pageSize >= p.total} onClick={() => setPage(page + 1)}>Next</Button></div>}

      <Modal open={Boolean(revoking)} onClose={() => !busy && setRevoking(null)} title="Revoke this unit?" description={`${revoking?.serialNumber}. This cannot be undone. Anyone scanning it will see a revoked warning.`}>
        <form onSubmit={revoke} className="space-y-3">
          <Field label="Internal reason"><Textarea name="reason" required minLength={5} maxLength={500} /></Field>
          <Field label="Public reason (shown to customers, optional)"><Input name="publicReason" maxLength={300} /></Field>
          <Button type="submit" variant="danger" className="w-full" loading={busy}>Confirm revocation</Button>
        </form>
      </Modal>
      <Modal open={editing} onClose={() => setEditing(false)} title="Edit display details" description="Registered, hashed fields cannot be changed. Revoke and register a new batch instead.">
        <form onSubmit={save} className="space-y-3">
          <Field label="Description"><Textarea name="description" defaultValue={p.description} required /></Field>
          <Field label="Image URL (https)"><Input name="imageUrl" type="url" defaultValue={p.imageUrl ?? ""} /></Field>
          <Field label={`Price (${p.currency})`}><Input name="price" type="number" step="0.01" min="0" defaultValue={p.price} required /></Field>
          <Button type="submit" className="w-full">Save</Button>
        </form>
      </Modal>
    </div>
  );
}

export function Labels({ productId }: { productId: string }) {
  const { data, error, reload } = useApi<{ value: string; serialNumber: string; name: string; brand: string; status: string }[]>(`/products/${productId}/labels`);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Loading />;
  const printable = data.filter((l) => l.status === "CONFIRMED");
  return (
    <div>
      <div className="no-print mb-3 flex flex-wrap items-center gap-3"><Button disabled={!printable.length} onClick={() => window.print()}><Printer className="size-4" />Print {printable.length} labels</Button><p className="text-sm text-muted">Only units confirmed on chain are printed.</p></div>
      <div className="print-area grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {printable.map((l) => <div key={l.value} className="break-inside-avoid rounded-lg border border-line bg-white p-3 text-center text-black"><p className="text-sm font-semibold">{l.brand} {l.name}</p><p className="text-xs">{l.serialNumber}</p><Barcode value={l.value} className="mx-auto max-w-full" /></div>)}
      </div>
    </div>
  );
}
