"use client";
import { Button } from "@/components/ui/button";

export default function DeskError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="py-12">
      <h1 className="text-2xl font-semibold">This page didn&apos;t load</h1>
      <p className="mt-2 text-muted-foreground">
        The database or the server may be restarting. Try again in a moment.
      </p>
      <Button className="mt-6" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
