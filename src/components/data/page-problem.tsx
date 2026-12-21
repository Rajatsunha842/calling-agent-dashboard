"use client";

/** Shown when a page fails to load: one clear sentence and one helpful action. */
export function PageProblem({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className="mx-auto mt-10 flex max-w-md flex-col items-center gap-3 rounded-xl border bg-card px-6 py-14 text-center">
      <p className="font-medium">This page could not be loaded, but your data is safe.</p>
      <button type="button" onClick={() => retry()} className="inline-flex h-9 items-center rounded-lg border bg-card px-4 text-sm font-medium hover:border-input">Try again</button>
    </div>
  );
}
