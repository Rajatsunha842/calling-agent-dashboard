"use client";

import { usePathname } from "next/navigation";
import { titleFor } from "@/lib/nav";

export function PageTitle() {
  return <h1 className="truncate text-lg font-semibold">{titleFor(usePathname())}</h1>;
}
