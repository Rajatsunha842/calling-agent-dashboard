/** Grey placeholder lines in the shape of the real content, with a soft shimmer. Shown while a page loads. */

const widths = [62, 48, 71, 55, 80, 44, 67, 58];
export const Line = ({ w = 60, className = "" }: { w?: number; className?: string }) => <div className={`shimmer h-3 rounded-md ${className}`} style={{ width: `${w}%` }} />;

export function Loading({ label, children }: { label: string; children: React.ReactNode }) {
  return <div role="status" aria-label={label} className="flex flex-col gap-4">{children}</div>;
}

export function FilterBarSkeleton({ fields = 5 }: { fields?: number }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      {Array.from({ length: fields }, (_, i) => <div key={i} className={`shimmer h-9 rounded-lg ${i === 0 ? "w-64" : "w-28"}`} />)}
    </div>
  );
}

export function TableSkeleton({ columns, rows = 10 }: { columns: number; rows?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="flex h-10 items-center gap-6 border-b px-5">
        {Array.from({ length: columns }, (_, c) => <div key={c} className="flex-1"><Line w={40} /></div>)}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex h-12 items-center gap-6 border-b px-5 last:border-0">
          {Array.from({ length: columns }, (_, c) => <div key={c} className="flex-1"><Line w={widths[(r * 3 + c * 5) % widths.length]} /></div>)}
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton({ lines = 4, className = "" }: { lines?: number; className?: string }) {
  return (
    <div className={`flex flex-col gap-4 rounded-xl border bg-card p-5 ${className}`}>
      <Line w={30} className="h-4" />
      {Array.from({ length: lines }, (_, i) => <Line key={i} w={widths[(i * 3 + 1) % widths.length]} />)}
    </div>
  );
}
