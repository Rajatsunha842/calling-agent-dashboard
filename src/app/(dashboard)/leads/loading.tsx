import { Line } from "@/components/data/skeletons";

/** The call sheet's shape: toolbar, grid rows, tabs. */
export default function LeadsLoading() {
  return (
    <div role="status" aria-label="Loading leads" className="flex h-[calc(100dvh-3.5rem)] flex-col">
      <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
        <div className="mr-auto w-40"><Line w={100} /></div>
        <div className="shimmer h-9 w-56 rounded-lg" />
        <div className="shimmer hidden h-9 w-24 rounded-lg sm:block" />
        <div className="shimmer h-9 w-36 rounded-lg" />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden border-t bg-card">
        {Array.from({ length: 16 }, (_, r) => (
          <div key={r} className="flex h-11 items-center gap-6 border-b px-4 sm:px-6">
            <div className="w-40 shrink-0"><Line w={50 + ((r * 17) % 40)} /></div>
            <div className="w-28 shrink-0"><Line w={80} /></div>
            <div className="hidden w-24 shrink-0 sm:block"><Line w={60} /></div>
            <div className="hidden flex-1 sm:block"><Line w={40 + ((r * 23) % 45)} /></div>
          </div>
        ))}
      </div>
      <div className="h-11 border-t bg-background" />
    </div>
  );
}
