"use client";

import { usePathname } from "next/navigation";

/**
 * The area each page is drawn in. Every page keeps the same centred, padded
 * frame; only the call sheet (Leads) uses the full width and height.
 */
export function MainFrame({ children }: { children: React.ReactNode }) {
  const wide = usePathname() === "/leads";
  return <main className={wide ? "w-full" : "mx-auto w-full max-w-7xl p-4 sm:p-6"}>{children}</main>;
}
