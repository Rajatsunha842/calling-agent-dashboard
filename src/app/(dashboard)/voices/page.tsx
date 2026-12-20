import type { Metadata } from "next";
import { asc, desc } from "drizzle-orm";
import { VoiceGrid } from "@/components/voices/voice-grid";
import { db, schema } from "@/db";
import { isSampleData } from "@/lib/agents";

export const metadata: Metadata = { title: "Voices" };

export default function VoicesPage() {
  const voices = db.select().from(schema.voices).orderBy(desc(schema.voices.favourite), asc(schema.voices.name)).all();
  const drafts = new Map(db.select().from(schema.agentDrafts).all().map((d) => [d.agentId, d.changes.voiceId]));
  const agents = db
    .select({ id: schema.agents.id, name: schema.agents.name, voiceId: schema.agents.voiceId, archived: schema.agents.archived })
    .from(schema.agents)
    .orderBy(asc(schema.agents.name))
    .all()
    .filter((a) => !a.archived)
    .map((a) => ({ id: a.id, name: a.name, voiceId: a.voiceId, draftVoiceId: typeof drafts.get(a.id) === "string" ? (drafts.get(a.id) as string) : null }));
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Every voice in your ElevenLabs account. &quot;Use this voice&quot; only prepares a draft for the agent: you see a before and after, and it goes live only when you publish and confirm.
      </p>
      <VoiceGrid
        voices={voices.map((v) => ({ id: v.id, name: v.name, category: v.category, description: v.description, language: v.language, accent: v.accent, labels: v.labels ?? {}, previewUrl: v.previewUrl, favourite: v.favourite }))}
        agents={agents}
        sampleData={isSampleData()}
      />
    </div>
  );
}
