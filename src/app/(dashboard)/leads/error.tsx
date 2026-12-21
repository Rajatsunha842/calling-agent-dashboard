"use client";

import { PageProblem } from "@/components/data/page-problem";

export default function RouteError({ retry }: { error: unknown; retry: () => void }) {
  return <PageProblem retry={retry} />;
}
