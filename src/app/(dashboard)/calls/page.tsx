import type { Metadata } from "next";
import { ClipboardList, PhoneCall } from "lucide-react";
import { PhasePlaceholder } from "@/components/phase-placeholder";
import { getRecordCounts } from "@/lib/data";

export const metadata: Metadata = { title: "Calls" };

export default function CallsPage() {
  const counts = getRecordCounts();
  return (
    <PhasePlaceholder
      phase={4}
      summary="Every call, with its recording and transcript."
      stats={[
        { label: "Calls stored", value: counts.calls, icon: PhoneCall },
        { label: "Call answer rows", value: counts.callAnswers, icon: ClipboardList },
      ]}
      planned={[
        "A list of calls with date, lead name, duration, outcome, lead status and credits",
        "Filters for date, outcome, lead status, minimum duration and agent",
        "Text search inside transcripts",
        "An audio player beside the transcript, shown as a chat, with timestamps that jump the audio",
        "Download buttons for the recording and the transcript",
      ]}
    />
  );
}
