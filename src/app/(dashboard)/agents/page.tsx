import type { Metadata } from "next";
import { Bot, PhoneCall } from "lucide-react";
import { PhasePlaceholder } from "@/components/phase-placeholder";
import { getRecordCounts } from "@/lib/data";

export const metadata: Metadata = { title: "Agents" };

export default function AgentsPage() {
  const counts = getRecordCounts();
  return (
    <PhasePlaceholder
      phase={5}
      summary="Your ElevenLabs agents and how each one is performing."
      stats={[
        { label: "Agents", value: counts.agents, icon: Bot },
        { label: "Calls stored", value: counts.calls, icon: PhoneCall },
      ]}
      planned={[
        "Per agent: calls, pickup rate, HOT rate, average duration and credits per call",
        "An editor for the prompt, first message, voice, language and main call settings",
        "Edits saved as a draft, with a before and after comparison",
        "Publishing only after you press Publish and confirm, with the old version kept for rollback",
        "A link to talk to the agent as a test",
      ]}
    />
  );
}
