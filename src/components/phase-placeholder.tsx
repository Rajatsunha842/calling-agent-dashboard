import { Hammer, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type Stat = { label: string; value: number; icon: LucideIcon };

/**
 * Stand-in for a page that a later phase builds. It shows what is already
 * stored for the page and what the page will contain.
 */
export function PhasePlaceholder({
  phase,
  summary,
  stats,
  planned,
}: {
  phase: number;
  summary: string;
  stats: Stat[];
  planned: string[];
}) {
  const empty = stats.every((stat) => stat.value === 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <Card key={label} className="gap-2">
            <CardHeader className="flex-row items-center justify-between">
              <CardDescription>{label}</CardDescription>
              <Icon className="size-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="text-2xl font-semibold tabular-nums">{value.toLocaleString("en-IN")}</CardContent>
          </Card>
        ))}
      </div>
      {empty ? (
        <p className="text-sm text-muted-foreground">
          Nothing is stored yet. Load the sample data with <code className="font-mono">npm run db:seed</code>.
        </p>
      ) : null}
      <Card>
        <CardHeader>
          <Badge variant="secondary">
            <Hammer />
            Built in phase {phase}
          </Badge>
          <CardTitle className="mt-2 text-base">{summary}</CardTitle>
          <CardDescription>The numbers above are already in the database. This page will add:</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            {planned.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
