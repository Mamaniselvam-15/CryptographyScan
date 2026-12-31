import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui";
import { Benefits, Section } from "@/features/public/content";
export const metadata: Metadata = { title: "For manufacturers" };
export default function Page() {
  return (
    <>
      <Section title="For Manufacturers" text="Give each unit a verifiable identity that customers can check without an app."><Benefits /></Section>
      <Section title="Getting approved">
        <ol className="max-w-2xl list-decimal space-y-2 pl-5 text-sm">
          <li>Create an account and complete your company profile.</li>
          <li>Connect MetaMask and sign a one-time message to prove you control the wallet. It costs no gas.</li>
          <li>An administrator reviews your application and authorizes the wallet on the smart contract.</li>
          <li>Register products, sign the transaction, and print your labels. Each transaction needs test ETH for gas.</li>
        </ol>
        <Button asChild size="lg" className="mt-6"><Link href="/register?as=manufacturer">Register as Manufacturer</Link></Button>
      </Section>
    </>
  );
}
