"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

/** A panel that slides in from the right. Closing it goes back to the list. */
export function SidePanel({ title, description, closeHref, children }: { title: string; description?: string; closeHref: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <Sheet open onOpenChange={(open) => !open && router.push(closeHref, { scroll: false })}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-b pr-10">
          <SheetTitle className="text-lg">{title}</SheetTitle>
          <SheetDescription>{description ?? "Lead details"}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-6 p-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
