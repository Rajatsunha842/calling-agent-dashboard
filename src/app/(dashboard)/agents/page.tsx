import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { AgentNumbers } from "@/components/agents/agent-numbers";
import { STATS_DAYS, listAgents } from "@/lib/agents";
import { formatDate } from "@/lib/time";

export const metadata: Metadata = { title: "Agents" };

export default function AgentsPage() {
  const agents = listAgents();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">Numbers cover the last {STATS_DAYS} days. Open an agent to edit it. Edits are saved as a draft and only go live when you publish and confirm.</p>
      {agents.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-card px-4 py-12 text-center text-sm text-muted-foreground">No agents yet. They appear here after the first sync with ElevenLabs.</p>
      ) : (
        agents.map((agent) => (
          <Link key={agent.id} href={`/agents/${encodeURIComponent(agent.id)}`} className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs transition-colors hover:border-primary/50">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{agent.name}</h2>
              {agent.hasDraft ? <Badge variant="warning">Unpublished draft</Badge> : null}
              {agent.archived ? <Badge variant="secondary">Archived</Badge> : null}
              {(agent.tags ?? []).map((tag) => (
                <Badge key={tag} variant="outline">{tag}</Badge>
              ))}
            </div>
            <AgentNumbers stats={agent.stats} />
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>Voice: {agent.voiceName ?? (agent.voiceId ? "not in your library" : "none")}</span>
              <span>Language: {agent.language ?? "—"}</span>
              <span>Model: {agent.llm ?? "—"}</span>
              {agent.updatedAt ? <span>Last changed on ElevenLabs: {formatDate(agent.updatedAt)}</span> : null}
            </div>
          </Link>
        ))
      )}
    </div>
  );
}
