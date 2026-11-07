"use client";

import { Button } from "@/components/ui/button";

export default function ProductError({ reset }: { reset: () => void }) {
  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <div className="max-w-md rounded-2xl border border-border bg-secondary/30 p-8 text-center">
        <h1 className="text-xl font-semibold">Product could not be loaded</h1>
        <p className="mt-2 text-sm text-muted-foreground">Please try again in a moment.</p>
        <Button type="button" onClick={reset} className="mt-5 rounded-xl">Try again</Button>
      </div>
    </main>
  );
}
