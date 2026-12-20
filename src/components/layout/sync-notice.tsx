import { AlertTriangle, FlaskConical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { SyncStatus } from "@/lib/data";
import { formatDateTime, formatTimeAgo } from "@/lib/time";

/** Tells the owner how fresh the numbers on screen are. */
export function SyncNotice({ status }: { status: SyncStatus }) {
  const when =
    status.lastSyncedAt == null ? null : (
      <span title={formatDateTime(status.lastSyncedAt)}>Last synced {formatTimeAgo(status.lastSyncedAt)}</span>
    );
  if (status.problem) {
    // Old data stays on screen; this says clearly that it is not fresh.
    return (
      <Badge variant="destructive" title={status.problem} className="max-w-[60vw] sm:max-w-none">
        <AlertTriangle />
        <span className="truncate">
          Could not sync
          <span className="hidden sm:inline">{when ? <>. {when}</> : null}</span>
        </span>
      </Badge>
    );
  }
  if (status.sampleData) {
    return (
      <Badge variant="warning" title="These are invented numbers. Real data appears once the keys are connected.">
        <FlaskConical />
        Sample data
      </Badge>
    );
  }
  if (!when) return <Badge variant="outline">Not synced yet</Badge>;
  return (
    <Badge variant="outline" className="text-muted-foreground">
      <span className="hidden sm:inline">{when}</span>
      <span className="sm:hidden">Synced {formatTimeAgo(status.lastSyncedAt!).replace(" minutes", " min").replace(" minute", " min")}</span>
    </Badge>
  );
}
