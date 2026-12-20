import type { Metadata } from "next";
import { AudioLines, Bot } from "lucide-react";
import { PhasePlaceholder } from "@/components/phase-placeholder";
import { getRecordCounts } from "@/lib/data";

export const metadata: Metadata = { title: "Voices" };

export default function VoicesPage() {
  const counts = getRecordCounts();
  return (
    <PhasePlaceholder
      phase={5}
      summary="Every voice in your ElevenLabs account."
      stats={[
        { label: "Voices", value: counts.voices, icon: AudioLines },
        { label: "Agents", value: counts.agents, icon: Bot },
      ]}
      planned={[
        "A grid of voices with name, language, accent and labels",
        "A play button for each voice's sample",
        "A box to type a test line in Hindi or English and hear it",
        "A favourites mark",
        "Use this voice for an agent, saved as a draft and published only after you confirm",
      ]}
    />
  );
}
