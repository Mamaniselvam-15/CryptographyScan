"use client";
import { ErrorState } from "@/components/ui";
export default function Error({ reset }: { reset: () => void }) {
  return <main className="mx-auto max-w-lg p-6"><ErrorState message="Something went wrong while showing this page." onRetry={reset} /></main>;
}
