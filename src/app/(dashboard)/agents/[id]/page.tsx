import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { AgentNumbers } from "@/components/agents/agent-numbers";
import { AgentEditor } from "@/components/agents/agent-editor";
import { Compare } from "@/components/agents/compare";
import { DraftActions, RestoreButton } from "@/components/agents/draft-actions";
import { Badge } from "@/components/ui/badge";
import { FIELD_BY_KEY } from "@/lib/agent-fields";
import { STATS_DAYS, getAgent, isSampleData, llmOptions, publishBlocker, voiceOptions } from "@/lib/agents";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Agent" };

const ORIGIN: Record<string, string> = { edit: "Edited here", voice: "Voice changed from the Voices page", restore: "Restored an earlier version" };

export default async function AgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = getAgent(decodeURIComponent(id));
  const back = (
    <Link href="/agents" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" /> All agents
    </Link>
  );
  if (!found) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <p className="rounded-xl border border-dashed bg-card px-4 py-12 text-center text-sm text-muted-foreground">This agent is not in the dashboard. Try Sync, or check the address.</p>
      </div>
    );
  }
  const { agent, live, draft, versions, stats } = found;
  const sample = isSampleData();
  const voices = voiceOptions();
  const voiceNames = new Map(voices.map((v) => [v.id, v.name]));
  const llms = await llmOptions([live.llm as string | null, draft?.changes.llm as string | null]);
  const draftKeys = draft ? Object.keys(draft.changes).filter((k) => FIELD_BY_KEY.has(k)) : [];

  return (
    <div className="flex flex-col gap-6">
      {back}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold">{agent.name}</h2>
          {draft ? <Badge variant="warning">Unpublished draft</Badge> : <Badge variant="secondary">No unpublished changes</Badge>}
          {sample ? (
            <span className="text-sm text-muted-foreground">Sample agent: the test link works once your real agents are synced.</span>
          ) : (
            <a href={`https://elevenlabs.io/app/talk-to?agent_id=${encodeURIComponent(agent.id)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-link hover:underline">
              <ExternalLink className="size-4" /> Talk to this agent
            </a>
          )}
        </div>
        {!sample ? <p className="text-xs text-muted-foreground">The test link opens ElevenLabs in a new tab and talks to the live version. A test conversation uses credits.</p> : null}
        <div className="rounded-xl border bg-card p-5">
          <div className="mb-3 text-sm text-muted-foreground">Last {STATS_DAYS} days</div>
          <AgentNumbers stats={stats} />
        </div>
      </div>

      {draft ? (
        <section id="draft" className="flex scroll-mt-20 flex-col gap-4 rounded-xl border bg-card p-5">
          <div>
            <h3 className="font-semibold">Draft: not live yet</h3>
            <p className="text-sm text-muted-foreground">
              {ORIGIN[draft.origin] ?? "Edited here"}, saved {formatDateTime(draft.updatedAt)}. Calls keep using the live version until you publish.
            </p>
          </div>
          <Compare before={live} after={{ ...live, ...draft.changes }} keys={draftKeys} voiceNames={voiceNames} />
          <DraftActions agentId={agent.id} agentName={agent.name} fieldCount={draftKeys.length} blocker={publishBlocker()} sampleData={sample} />
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h3 className="font-semibold">Edit</h3>
        <AgentEditor
          key={`${draft?.updatedAt?.getTime() ?? "live"}-${agent.syncedAt.getTime()}`}
          agentId={agent.id}
          live={live}
          draft={draft?.changes ?? {}}
          voices={voices.map((v) => ({ value: v.id, label: [v.favourite ? "★" : "", v.name, [v.language, v.accent].filter(Boolean).join(", ")].filter(Boolean).join(" · ").replace("★ · ", "★ ") }))}
          llms={llms}
        />
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h3 className="font-semibold">Earlier versions</h3>
          <p className="text-sm text-muted-foreground">A copy is kept every time you publish from this dashboard. Restoring one makes a draft first, so you can check it before it goes live.</p>
        </div>
        {versions.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card px-4 py-8 text-center text-sm text-muted-foreground">Nothing has been published from the dashboard yet.</p>
        ) : (
          <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {versions.map((version) => (
            <details key={version.id} className="p-5">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3">
                <span>
                  <span className="font-medium">{formatDateTime(version.publishedAt)}</span>
                  <span className="ml-2 text-sm text-muted-foreground">
                    {ORIGIN[version.origin] ?? "Edited here"}: {version.changedFields.map((k) => FIELD_BY_KEY.get(k)?.label ?? k).join(", ")}
                    {version.sentToElevenLabs ? "" : " (sample data only)"}
                  </span>
                </span>
                <RestoreButton versionId={version.id} />
              </summary>
              <div className="mt-4">
                <p className="mb-2 text-sm text-muted-foreground">What this publish changed. Restoring puts back the &quot;Before&quot; column.</p>
                <Compare before={version.before} after={version.after} keys={version.changedFields} voiceNames={voiceNames} afterLabel="After" />
              </div>
            </details>
          ))}
          </div>
        )}
      </section>
    </div>
  );
}
