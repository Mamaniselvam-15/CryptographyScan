import type { Metadata } from "next";
import { History } from "@/features/public/history";
export const metadata: Metadata = { title: "My scans" };
export default function Page() { return <History />; }
