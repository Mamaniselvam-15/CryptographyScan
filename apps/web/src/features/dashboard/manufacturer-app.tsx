"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeftRight, BarChart3, Barcode, Building2, Copy, LayoutDashboard, Package, PlusSquare, ScanLine, Settings as Cog, Wallet } from "lucide-react";
import { Shell, type NavItem } from "@/components/shell";
import { Empty, ErrorState, Field, Loading, PageHeader, Select } from "@/components/ui";
import { useApi } from "@/hooks/use-api";
import type { Page } from "@/services/api";
import { ApplicationStatus, Profile, Settings, WalletPanel } from "./account";
import { Charts, Stats, useRange } from "./charts";
import { Labels, ProductView } from "./product-detail";
import { RegisterProduct } from "./register-form";
import { Alerts, Products, Scans, Transactions } from "./tables";

const ITEMS: NavItem[] = [["", "Overview", LayoutDashboard], ["register", "Register Product", PlusSquare], ["products", "My Products", Package], ["barcodes", "Barcode Generator", Barcode], ["scans", "Scan History", ScanLine], ["alerts", "Duplicate Alerts", Copy], ["transactions", "Blockchain Transactions", ArrowLeftRight], ["analytics", "Analytics", BarChart3], ["wallet", "Wallet", Wallet], ["profile", "Company Profile", Building2], ["settings", "Settings", Cog]];

function Overview({ title }: { title: string }) {
  const range = useRange();
  return <><PageHeader title={title}>{range.control}</PageHeader>{title === "Overview" && <><ApplicationStatus /><div className="mb-5"><Stats query={range.query} /></div></>}<Charts query={range.query} /></>;
}

function Generator() {
  const selected = useSearchParams().get("product") ?? "";
  const { data, error, reload } = useApi<Page<{ id: string; name: string; batch: string }>>("/products?pageSize=100");
  return (
    <>
      <PageHeader title="Barcode Generator" text="CODE128 labels for your registered units." />
      {error ? <ErrorState message={error.message} onRetry={reload} /> : !data ? <Loading /> : !data.items.length ? <Empty title="No products yet"><Link className="text-link underline" href="/dashboard/register">Register a product</Link></Empty> : (
        <div className="space-y-4">
          <div className="no-print max-w-md"><Field label="Product and batch"><Select value={selected} onChange={(e) => window.history.replaceState(null, "", `/dashboard/barcodes?product=${e.target.value}`)}><option value="">Choose a product</option>{data.items.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.batch}</option>)}</Select></Field></div>
          {selected && <Labels key={selected} productId={selected} />}
        </div>
      )}
    </>
  );
}

export function ManufacturerDashboard({ slug }: { slug: string[] }) {
  const [page = "", id] = slug;
  const view = page === "products" && id ? <ProductView id={id} base="/dashboard" />
    : ({
      "": <Overview title="Overview" />, register: <RegisterProduct />, products: <Products base="/dashboard" />, barcodes: <Generator />, scans: <Scans title="Scan History" />,
      alerts: <Alerts />, transactions: <Transactions title="Blockchain Transactions" />, analytics: <Overview title="Analytics" />, wallet: <WalletPanel />, profile: <Profile />, settings: <Settings />,
    } as Record<string, React.ReactNode>)[page] ?? <Empty title="Page not found" />;
  return <Shell base="/dashboard" items={ITEMS} roles={page === "profile" ? ["MANUFACTURER", "CUSTOMER"] : ["MANUFACTURER"]}>{view}</Shell>;
}
