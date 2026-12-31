import type { Metadata } from "next";
import { Blockchain, Faq, Section, Steps } from "@/features/public/content";
export const metadata: Metadata = { title: "How it works" };
export default function Page() {
  return (
    <>
      <Section title="How It Works" text="From registration to verification, each step can be checked."><Steps /></Section>
      <Section title="Possible results">
        <dl className="grid gap-3 sm:grid-cols-2">
          {[["Verified record", "Database, recomputed hash and blockchain agree."], ["Duplicate alert", "Records agree, but scan activity is unusual."], ["Authentication failed", "Unknown or unregistered code, or the data no longer matches."], ["Revoked", "The unit was withdrawn by its manufacturer or an administrator."], ["Registration pending", "The transaction still needs confirmations."], ["Verification unavailable", "A service is unreachable. No judgement is made about the product."]].map(([t, d]) => <div key={t} className="rounded-lg border border-line bg-card p-4"><dt className="font-medium">{t}</dt><dd className="mt-1 text-sm text-muted">{d}</dd></div>)}
        </dl>
      </Section>
      <Section title="On the blockchain"><Blockchain /></Section>
      <Section title="Questions"><Faq /></Section>
    </>
  );
}
