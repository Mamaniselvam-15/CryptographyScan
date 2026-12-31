import type { Metadata } from "next";
import { Suspense } from "react";
import { ManufacturerDashboard } from "@/features/dashboard/manufacturer-app";
import { Loading } from "@/components/ui";
export const metadata: Metadata = { title: "Dashboard" };
export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  return <Suspense fallback={<Loading />}><ManufacturerDashboard slug={(await params).slug ?? []} /></Suspense>;
}
