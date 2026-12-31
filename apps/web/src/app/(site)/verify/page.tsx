import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { VerifyClient } from "@/features/verify/verify-client";
export const metadata: Metadata = { title: "Verify product" };
export default function Page() { return <Suspense fallback={<div className="mx-auto max-w-xl p-4"><Loading /></div>}><VerifyClient /></Suspense>; }
