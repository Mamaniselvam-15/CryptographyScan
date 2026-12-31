import type { Metadata } from "next";
import { Section } from "@/features/public/content";
export const metadata: Metadata = { title: "About" };
export default function Page() {
  return (
    <Section title="About CryptographyScan">
      <div className="max-w-2xl space-y-4 text-muted">
        <p>CryptographyScan is a blockchain-based product authentication and counterfeit detection system using cryptographic hashing and barcode verification.</p>
        <p>It combines serialized CODE128 barcodes, SHA-256 fingerprints, a Solidity registry on Ethereum Sepolia and rule-based scan monitoring.</p>
        <h2 className="pt-4 text-lg font-semibold text-fg">What it can and cannot tell you</h2>
        <p>A verified blockchain record confirms registered data integrity. A copied barcode can still appear on a counterfeit physical product, so treat warnings seriously and buy from sellers you trust.</p>
        <h2 className="pt-4 text-lg font-semibold text-fg">Privacy</h2>
        <p>Scans store the code, time, method, chosen platform and a one-way identifier for your browser session. No location or device fingerprint is collected, and nothing about customers is written to the blockchain.</p>
      </div>
    </Section>
  );
}
