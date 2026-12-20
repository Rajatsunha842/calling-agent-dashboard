import type { Metadata } from "next";
import { Bot, MessageCircleQuestion, PhoneCall, Users } from "lucide-react";
import { PhasePlaceholder } from "@/components/phase-placeholder";
import { getRecordCounts } from "@/lib/data";

export const metadata: Metadata = { title: "Overview" };

export default function OverviewPage() {
  const counts = getRecordCounts();
  return (
    <PhasePlaceholder
      phase={3}
      summary="The whole operation at a glance."
      stats={[
        { label: "Leads stored", value: counts.leads, icon: Users },
        { label: "Calls stored", value: counts.calls, icon: PhoneCall },
        { label: "Follow-up questions", value: counts.followUps, icon: MessageCircleQuestion },
        { label: "Agents", value: counts.agents, icon: Bot },
      ]}
      planned={[
        "Date range picker (Today, 7 days, 30 days, custom) and an agent filter",
        "Number tiles: calls placed, answered, completed, HOT, WARM, COLD, credits spent and credits left",
        "Spend: credits per day, cost per call and per HOT lead, shown in rupees too",
        "Calling: calls per day by outcome, the Leads to Paid funnel, pickup rate by hour",
        "Queue: how many leads are NEW, RETRY, CALLBACK, HOLD, DNC and DONE",
        "Action lists: callbacks due, newest HOT leads, open follow-up questions",
      ]}
    />
  );
}
