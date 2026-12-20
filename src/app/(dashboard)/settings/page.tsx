import type { Metadata } from "next";
import { SlidersHorizontal, Users } from "lucide-react";
import { PhasePlaceholder } from "@/components/phase-placeholder";
import { getRecordCounts } from "@/lib/data";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  const counts = getRecordCounts();
  return (
    <PhasePlaceholder
      phase={6}
      summary="Call settings, lead upload, backups and connections."
      stats={[
        { label: "Sheet settings stored", value: counts.settings, icon: SlidersHorizontal },
        { label: "Leads stored", value: counts.leads, icon: Users },
      ]}
      planned={[
        "Call settings from the sheet, with a confirmation before calling is turned on or sped up",
        "Lead upload from CSV: preview, column mapping, phone clean-up, duplicate and invalid checks",
        "New leads added with status HOLD, never overwriting existing rows",
        "Sync now, last sync time, and a backup download of the Leads tab",
        "Connections for the ElevenLabs key, the sheet and the plan price, each with a test button",
      ]}
    />
  );
}
