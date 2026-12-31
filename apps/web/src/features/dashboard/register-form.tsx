"use client";
import Link from "next/link";
import { useState } from "react";
import { createProductSchema, manufacturingSchema, productInfoSchema } from "@cs/shared";
import { Button, Card, ErrorState, Field, Input, Loading, Mono, PageHeader, Textarea } from "@/components/ui";
import { useApi } from "@/hooks/use-api";
import { api } from "@/services/api";
import { cn } from "@/lib/utils";
import { RegisterOnChain } from "./register-chain";
import { ProductView } from "./product-detail";
import type { Manufacturer } from "./account";

const STEPS = ["Product information", "Manufacturing", "Product identity", "Blockchain", "Completion"];
type FieldDef = [name: string, label: string, type?: string, hint?: string];
const INFO: FieldDef[] = [["name", "Product Name"], ["brand", "Brand Name"], ["category", "Product Category"], ["description", "Product Description", "textarea"], ["imageUrl", "Product Image URL", "url", "Optional, https only"], ["modelNumber", "Model Number"], ["sku", "SKU"], ["price", "Price", "number"], ["currency", "Currency", "text", "3-letter code, such as INR"]];
const MAKING: FieldDef[] = [["batchNumber", "Batch Number"], ["manufacturingDate", "Manufacturing Date", "date"], ["expiryDate", "Expiry Date", "date", "Optional"], ["location", "Manufacturing Location"], ["quantity", "Quantity", "number", "1 to 500 units"], ["serialNumber", "Unique Serial Number", "text", "For more than one unit this is a prefix: SN becomes SN-0001, SN-0002…"]];

export function RegisterProduct() {
  const me = useApi<Manufacturer>("/manufacturers/me");
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Record<string, string>>({ currency: "INR", quantity: "1" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [key, setKey] = useState(() => crypto.randomUUID()); // same key on retry, so no duplicate product
  const [productId, setProductId] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  if (me.loading && !me.error) return <Loading />;
  if (me.error?.code === "NO_PROFILE" || (me.data && me.data.status !== "APPROVED"))
    return <ErrorState message="Your company profile and wallet must be approved before you can register products." />;
  if (me.error) return <ErrorState message={me.error.message} onRetry={me.reload} />;

  function next() {
    const result = (step === 0 ? productInfoSchema : manufacturingSchema).safeParse(draft);
    const found: Record<string, string> = {};
    if (!result.success) for (const i of result.error.issues) found[String(i.path[0])] ??= i.message;
    if (step === 1 && draft.expiryDate && draft.expiryDate <= (draft.manufacturingDate ?? "")) found.expiryDate = "Expiry must be after manufacturing date";
    setErrors(found);
    if (!Object.keys(found).length) setStep(step + 1);
  }
  async function create() {
    setBusy(true); setFormError("");
    try {
      const body = createProductSchema.parse({ ...draft, idempotencyKey: key });
      const p = await api<{ id: string }>("/products", { method: "POST", body });
      setProductId(p.id); setStep(3);
    } catch (e) { setFormError((e as Error).message); }
    finally { setBusy(false); }
  }
  const reset = () => { setStep(0); setDraft({ currency: "INR", quantity: "1" }); setProductId(""); setKey(crypto.randomUUID()); };

  const fields = (defs: FieldDef[]) => (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); next(); }}>
      {step === 1 && <Field label="Manufacturer Name" hint="From your approved profile"><Input value={me.data!.companyName} readOnly /></Field>}
      {defs.map(([name, text, type = "text", hint]) => {
        const props = { name, value: draft[name] ?? "", onChange: (e: { target: { value: string } }) => setDraft({ ...draft, [name]: e.target.value }) };
        return <div key={name} className={cn(type === "textarea" && "sm:col-span-2")}><Field label={text} hint={hint} error={errors[name]}>{type === "textarea" ? <Textarea {...props} /> : <Input {...props} type={type} step={name === "price" ? "0.01" : undefined} />}</Field></div>;
      })}
      <div className="flex gap-2 sm:col-span-2">{step > 0 && <Button variant="outline" onClick={() => setStep(step - 1)}>Back</Button>}<Button type="submit">Continue</Button></div>
    </form>
  );

  return (
    <div>
      <PageHeader title="Register Product" text="Every physical unit receives its own identity and barcode." />
      <ol className="mb-5 grid grid-cols-5 gap-1" aria-label="Progress">
        {STEPS.map((s, i) => <li key={s} aria-current={i === step ? "step" : undefined} className={cn("border-t-4 pt-1 text-xs", i <= step ? "border-primary" : "border-line text-muted")}>{i + 1}<span className="hidden sm:inline">. {s}</span></li>)}
      </ol>
      {step === 0 && <Card>{fields(INFO)}</Card>}
      {step === 1 && <Card>{fields(MAKING)}</Card>}
      {step === 2 && (
        <Card className="space-y-3 text-sm">
          <p>Saving creates {draft.quantity} unit{draft.quantity === "1" ? "" : "s"}. The server generates the Product ID, each Unit ID, each barcode value and each SHA-256 hash.</p>
          <p className="text-muted">After saving, the hashed fields (name, brand, batch, serial and dates) cannot be edited.</p>
          <p>Hashing wallet: <Mono>{me.data!.wallet?.address}</Mono></p>
          {formError && <p role="alert" className="text-bad-fg">{formError}</p>}
          <div className="flex gap-2"><Button variant="outline" onClick={() => setStep(1)}>Back</Button><Button loading={busy} onClick={() => void create()}>Generate identities</Button></div>
        </Card>
      )}
      {step === 3 && (
        <div className="space-y-4">
          <RegisterOnChain productId={productId} onDone={() => setStep(4)} />
          <p className="text-sm text-muted">The draft is saved. You can also finish later from <Link className="text-link underline" href={`/dashboard/products/${productId}`}>this product</Link>.</p>
        </div>
      )}
      {step === 4 && (
        <div className="space-y-4">
          <Card className="border-ok/50 bg-ok/10"><p className="font-medium text-ok-fg">Registration confirmed</p><div className="mt-3 flex flex-wrap gap-2"><Button asChild variant="outline"><Link href={`/dashboard/barcodes?product=${productId}`}>Print barcode labels</Link></Button><Button asChild variant="outline"><Link href="/dashboard/transactions">View transaction</Link></Button><Button onClick={reset}>Register another</Button></div></Card>
          <ProductView id={productId} base="/dashboard" />
        </div>
      )}
    </div>
  );
}
