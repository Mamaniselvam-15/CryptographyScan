import Link from "next/link";
import { ScanLine } from "lucide-react";
import { Button } from "@/components/ui";
import { Illustration } from "@/features/public/hero";
import { Stats } from "@/features/public/stats";
import { Benefits, Blockchain, Faq, Features, PlatformCards, Section, Steps } from "@/features/public/content";

export default function Home() {
  return (
    <>
      <div className="relative">
        <div className="grid-bg absolute inset-0 -z-10" aria-hidden />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-16 lg:grid-cols-2 lg:pt-24">
          <div>
            <p className="font-mono text-sm text-link">Scan. Verify. Trust.</p>
            <h1 className="mt-3 text-4xl font-semibold sm:text-6xl">Verify Products. Protect Trust.</h1>
            <p className="mt-5 max-w-lg text-lg text-muted">Check product registration and integrity using barcode scanning, SHA-256 cryptography and blockchain technology.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/verify"><ScanLine className="size-5" />Scan a Product</Link></Button>
              <Button asChild size="lg" variant="outline"><Link href="/register?as=manufacturer">Register as Manufacturer</Link></Button>
            </div>
          </div>
          <Illustration />
        </div>
      </div>
      <Stats />
      <Section title="How It Works"><Steps /></Section>
      <Section title="Where did you buy it?" text="Pick a purchase platform before verifying, or skip."><PlatformCards /></Section>
      <Section title="Core Features"><Features /></Section>
      <Section title="Blockchain Technology" text="The blockchain holds just enough to show whether a record has changed."><Blockchain /></Section>
      <Section title="Manufacturer Benefits"><Benefits /></Section>
      <Section title="Frequently Asked Questions"><Faq /></Section>
      <section className="mx-auto mt-20 max-w-6xl px-4">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-navy p-8 text-white">
          <div><h2 className="text-2xl font-semibold">Have a product in your hand?</h2><p className="mt-1 text-sm text-slate-300">Check its barcode in a few seconds.</p></div>
          <Button asChild size="lg"><Link href="/verify">Scan a Product</Link></Button>
        </div>
      </section>
    </>
  );
}
