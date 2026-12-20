import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-4 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-muted-foreground">That page does not exist in the dashboard.</p>
      <Button asChild>
        <Link href="/">Back to Overview</Link>
      </Button>
    </main>
  );
}
