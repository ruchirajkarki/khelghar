import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-24">
      <h1 className="text-2xl font-semibold">Nothing here</h1>
      <p className="mt-2 text-muted-foreground">
        It may have been deleted, or your role doesn&apos;t include this page.
      </p>
      <Button asChild className="mt-6">
        <Link href="/">Go to the control room</Link>
      </Button>
    </main>
  );
}
