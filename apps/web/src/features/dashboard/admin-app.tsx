"use client";
import { ArrowLeftRight, BarChart3, Ban, ClipboardList, Copy, Flag, LayoutDashboard, Package, ScanLine, Settings as Cog, UserCheck, Users as UsersIcon } from "lucide-react";
import { Shell, type NavItem } from "@/components/shell";
import { Empty, PageHeader } from "@/components/ui";
import { AdminSettings, Approvals, Users } from "./admin";
import { Charts, Stats, useRange } from "./charts";
import { ProductView } from "./product-detail";
import { Alerts, AuditLogs, Products, Reports, Revocations, Scans, Transactions } from "./tables";

const ITEMS: NavItem[] = [["", "Overview", LayoutDashboard], ["users", "User Management", UsersIcon], ["manufacturers", "Manufacturer Approvals", UserCheck], ["products", "Product Management", Package], ["blockchain", "Blockchain Records", ArrowLeftRight], ["scans", "Scan Monitoring", ScanLine], ["alerts", "Duplicate Alerts", Copy], ["reports", "Suspicious Reports", Flag], ["revoked", "Revoked Products", Ban], ["analytics", "Analytics", BarChart3], ["audit", "Audit Logs", ClipboardList], ["settings", "Settings", Cog]];

function Overview({ title }: { title: string }) {
  const range = useRange();
  return <><PageHeader title={title}>{range.control}</PageHeader>{title === "Overview" && <div className="mb-5"><Stats query={range.query} admin /></div>}<Charts query={range.query} /></>;
}

export function AdminDashboard({ slug }: { slug: string[] }) {
  const [page = "", id] = slug;
  const view = page === "products" && id ? <ProductView id={id} base="/admin" />
    : ({
      "": <Overview title="Overview" />, users: <Users />, manufacturers: <Approvals />, products: <Products base="/admin" />, blockchain: <Transactions title="Blockchain Records" />,
      scans: <Scans title="Scan Monitoring" />, alerts: <Alerts admin />, reports: <Reports />, revoked: <Revocations />, analytics: <Overview title="Analytics" />, audit: <AuditLogs />, settings: <AdminSettings />,
    } as Record<string, React.ReactNode>)[page] ?? <Empty title="Page not found" />;
  return <Shell base="/admin" items={ITEMS} roles={["ADMIN"]}>{view}</Shell>;
}
