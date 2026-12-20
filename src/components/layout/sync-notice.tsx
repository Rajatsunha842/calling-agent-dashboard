import { AlertTriangle, FlaskConical, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { SyncStatus } from "@/lib/data";
import { formatDateTime, formatTimeAgo } from "@/lib/time";

/** Tells the owner how fresh the numbers on screen are. */
export function SyncNotice({ status }: { status: SyncStatus }) {
  if (status.sampleData) {
    return (
      <Badge variant="warning" title="These are invented numbers. Real data appears once the keys are connected.">
        <FlaskConical />
        Sample data
      </Badge>
    );
  }
  if (status.lastSyncedAt == null) {
    return <Badge variant="outline">Not synced yet</Badge>;
  }
  const when = (
    <span title={formatDateTime(status.lastSyncedAt)}>Last synced {formatTimeAgo(status.lastSyncedAt)}</span>
  );
  if (!status.lastSyncOk) {
    return (
      <Badge variant="destructive" title={status.lastSyncMessage ?? undefined}>
        <AlertTriangle />
        Could not sync. {when}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-muted-foreground">
      <RefreshCw />
      {when}
    </Badge>
  );
}
