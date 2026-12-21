import type { Metadata } from "next";
import { Download } from "lucide-react";
import { PlanPriceForm } from "@/components/overview/plan-price-form";
import { CallSettingsForm } from "@/components/settings/call-settings-form";
import { Connections } from "@/components/settings/connections";
import { LeadUpload } from "@/components/settings/lead-upload";
import { SyncNow } from "@/components/settings/sync-now";
import { connectionStatus } from "@/lib/connections";
import { getSyncStatus } from "@/lib/data";
import { formatNumber, formatRupees } from "@/lib/format";
import { getPlanPrice } from "@/lib/overview";
import { getSheetSettings, isSampleData, listBackups, sheetWriteBlocker } from "@/lib/settings-service";
import { formatDateTime, formatTimeAgo } from "@/lib/time";
import { db, schema } from "@/db";

export const metadata: Metadata = { title: "Settings" };

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-20 flex-col gap-4 rounded-xl border bg-card p-5">
      <div>
        <h2 id={`${id}-title`} className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

export default function SettingsPage() {
  const sample = isSampleData();
  const sync = getSyncStatus();
  const settings = getSheetSettings();
  const backups = listBackups();
  const blocker = sheetWriteBlocker("settings");
  const uploadBlocker = sheetWriteBlocker("leads");
  const planPrice = getPlanPrice();
  const plan = db.select().from(schema.subscription).get();
  const perThousand = planPrice && plan?.creditsLimit ? (planPrice / plan.creditsLimit) * 1000 : null;
  const download = "inline-flex h-9 items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent";

  return (
    <div className="flex flex-col gap-5">
      <Section id="data" title="Data" description="The dashboard keeps its own copy of your sheet and your ElevenLabs calls, refreshed every few minutes.">
        <p className="text-sm">
          {sample
            ? "Showing sample data. The first sync with your real sheet or ElevenLabs replaces it."
            : sync.lastSyncedAt
              ? `Last synced ${formatTimeAgo(sync.lastSyncedAt)} (${formatDateTime(sync.lastSyncedAt)}).`
              : "Not synced yet."}
        </p>
        {sync.problem ? <p className="text-sm text-destructive">The latest sync had a problem: {sync.problem}</p> : null}
        <SyncNow />
        <div className="flex flex-col gap-2 border-t pt-4">
          <h3 className="text-sm font-semibold">Backups of the Leads tab</h3>
          <p className="text-sm text-muted-foreground">A backup is a CSV file of the whole Leads tab as it is at that moment. One is also saved automatically before every lead upload. The newest 30 are kept on the server.</p>
          <div>
            <a href="/api/backups/leads" className={download}><Download className="size-4" /> Back up the Leads tab now</a>
          </div>
          {backups.length > 0 ? (
            <ul className="divide-y rounded-lg border text-sm">
              {backups.slice(0, 8).map((backup) => (
                <li key={backup.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>
                    {formatDateTime(backup.madeAt)}
                    <span className="ml-2 text-muted-foreground">{backup.beforeImport ? "before a lead upload" : "made by hand"}, {formatNumber(Math.max(1, Math.round(backup.bytes / 1024)))} KB</span>
                  </span>
                  <a href={`/api/backups/file?name=${encodeURIComponent(backup.name)}`} className="text-link hover:underline">Download</a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No backups yet.</p>
          )}
        </div>
      </Section>

      <Section id="call-settings" title="Call settings" description="These live in the Settings tab of your Google Sheet. The sheet does the dialing, so a change here is written there, after you confirm it.">
        <CallSettingsForm items={settings.editable} blocker={blocker} sampleData={sample} />
        {settings.others.length > 0 ? (
          <details className="border-t pt-3">
            <summary className="cursor-pointer text-sm font-medium">Other settings in the sheet ({settings.others.length}, view only)</summary>
            <p className="mt-2 text-sm text-muted-foreground">Change these in the sheet itself.</p>
            <dl className="mt-2 divide-y rounded-lg border text-sm">
              {settings.others.map((row) => (
                <div key={row.key} className="grid gap-x-4 gap-y-0.5 px-3 py-2 sm:grid-cols-[14rem_1fr]">
                  <dt className="font-mono text-xs text-muted-foreground sm:pt-0.5">{row.key}</dt>
                  <dd className="min-w-0 break-words">
                    {row.value || <span className="text-muted-foreground">(empty)</span>}
                    {row.description ? <div className="text-xs text-muted-foreground">{row.description}</div> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        ) : null}
      </Section>

      <Section id="upload" title="Lead upload" description="Add new leads from a CSV file. They are added to the end of the Leads tab with status HOLD, so nothing is dialed until you release them. Existing rows are never changed or removed.">
        <LeadUpload blocker={uploadBlocker} sampleData={sample} />
      </Section>

      <Section id="connections" title="Connections" description="Keys are saved in the .env file on the server and are never sent back to the browser.">
        <Connections status={connectionStatus()} />
        <div className="flex flex-col gap-2 border-t pt-4">
          <h3 className="text-sm font-semibold">Plan price</h3>
          <PlanPriceForm price={planPrice} />
          <p className="text-sm text-muted-foreground">
            {perThousand != null
              ? `With ${formatNumber(plan!.creditsLimit!)} credits in the plan, 1,000 credits are counted as ${formatRupees(perThousand)}. The Overview uses this to show costs in rupees.`
              : "Enter what you pay ElevenLabs each month, so the Overview can show costs in rupees."}
          </p>
        </div>
      </Section>
    </div>
  );
}
