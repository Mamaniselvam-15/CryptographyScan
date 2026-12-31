import type { Metadata } from "next";
import { AdminDashboard } from "@/features/dashboard/admin-app";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  return <AdminDashboard slug={(await params).slug ?? []} />;
}
