import type { Metadata } from "next";
import { PlatformCards, Section } from "@/features/public/content";
export const metadata: Metadata = { title: "Choose platform" };
export default function Page() { return <Section title="Choose your purchase platform" text="This helps spot one code being sold in several places."><PlatformCards /></Section>; }
