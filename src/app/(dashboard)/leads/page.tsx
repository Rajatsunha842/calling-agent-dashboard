import type { Metadata } from "next";
import { ClipboardList, MessageCircleQuestion, Users } from "lucide-react";
import { PhasePlaceholder } from "@/components/phase-placeholder";
import { getRecordCounts } from "@/lib/data";

export const metadata: Metadata = { title: "Leads" };

export default function LeadsPage() {
  const counts = getRecordCounts();
  return (
    <PhasePlaceholder
      phase={4}
      summary="Every lead in one searchable table."
      stats={[
        { label: "Leads stored", value: counts.leads, icon: Users },
        { label: "Call answer rows", value: counts.callAnswers, icon: ClipboardList },
        { label: "Follow-up questions", value: counts.followUps, icon: MessageCircleQuestion },
      ]}
      planned={[
        "Search, plus filters for status, lead status, attempts, last call date and payment status",
        "A detail panel per lead: contact info, every call, question answers, summary and callback time",
        "A link from each lead to its call transcript",
        "Export of the filtered list to CSV",
      ]}
    />
  );
}
