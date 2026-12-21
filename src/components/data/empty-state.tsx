import Link from "next/link";

const action = "inline-flex h-9 items-center rounded-lg border bg-card px-4 text-sm font-medium text-foreground hover:border-input";

/** Shown when there is nothing to list: one clear sentence and one helpful next step. */
export function EmptyState({ message, href, label, onAction }: { message: string; href?: string; label: string; onAction?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border bg-card px-6 py-14 text-center">
      <p className="font-medium">{message}</p>
      {href ? <Link href={href} className={action}>{label}</Link> : <button type="button" onClick={onAction} className={action}>{label}</button>}
    </div>
  );
}
