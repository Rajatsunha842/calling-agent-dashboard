import Link from "next/link";
import { formatNumber } from "@/lib/format";
import { PAGE_SIZE, queryString } from "@/lib/people";

/** "Showing 1 to 50 of 320" with previous and next links. */
export function Pager({ path, query, page, pages, total, noun }: { path: string; query: Record<string, string | number | undefined>; page: number; pages: number; total: number; noun: string }) {
  const link = "rounded-md border bg-card px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground";
  const off = "rounded-md border px-3 py-1.5 text-sm text-muted-foreground opacity-50";
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>
        Showing {formatNumber(from)} to {formatNumber(Math.min(total, page * PAGE_SIZE))} of {formatNumber(total)} {noun}
      </span>
      {pages > 1 ? (
        <span className="flex items-center gap-2">
          {page > 1 ? <Link className={link} href={`${path}${queryString({ ...query, page: page - 1 })}`}>Previous</Link> : <span className={off}>Previous</span>}
          <span className="tabular-nums">Page {page} of {pages}</span>
          {page < pages ? <Link className={link} href={`${path}${queryString({ ...query, page: page + 1 })}`}>Next</Link> : <span className={off}>Next</span>}
        </span>
      ) : null}
    </div>
  );
}

export const fieldClass = "h-9 rounded-md border bg-background px-2 text-sm";
export const labelClass = "flex flex-col gap-1 text-xs text-muted-foreground";
export const buttonClass = "inline-flex h-9 items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent hover:text-accent-foreground";
