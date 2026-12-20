import type { AgentValues } from "@/db/schema";

/**
 * The agent settings the dashboard can edit, and where each one lives in
 * the ElevenLabs agent (paths checked against the live agent's layout
 * under `conversation_config`).
 */
export type AgentField = {
  key: string;
  label: string;
  help?: string;
  group: "Conversation" | "Call timing" | "Voice tuning" | "AI model";
  path: string[];
  kind: "longtext" | "text" | "voice" | "language" | "llm" | "number";
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
};

export const AGENT_FIELDS: AgentField[] = [
  { key: "prompt", label: "Prompt", help: "The instructions the agent follows on every call.", group: "Conversation", path: ["agent", "prompt", "prompt"], kind: "longtext" },
  { key: "firstMessage", label: "First message", help: "What the agent says first. Leave empty to let the other person speak first.", group: "Conversation", path: ["agent", "first_message"], kind: "text" },
  { key: "voiceId", label: "Voice", group: "Conversation", path: ["tts", "voice_id"], kind: "voice" },
  { key: "language", label: "Language", help: "The agent's main language.", group: "Conversation", path: ["agent", "language"], kind: "language" },
  { key: "maxDurationSecs", label: "Longest call", help: "The call is ended when it reaches this length.", group: "Call timing", path: ["conversation", "max_duration_seconds"], kind: "number", unit: "seconds", min: 30, step: 1 },
  { key: "turnTimeout", label: "Wait before speaking again", help: "How long the agent waits in silence before it speaks again.", group: "Call timing", path: ["turn", "turn_timeout"], kind: "number", unit: "seconds", min: 1, step: 0.5 },
  { key: "silenceEndCallTimeout", label: "Hang up after silence", help: "The call is ended after this much silence. -1 means never.", group: "Call timing", path: ["turn", "silence_end_call_timeout"], kind: "number", unit: "seconds", min: -1, step: 1 },
  { key: "speed", label: "Speaking speed", help: "1 is normal. Lower is slower, higher is faster.", group: "Voice tuning", path: ["tts", "speed"], kind: "number", min: 0.5, max: 2, step: 0.01 },
  { key: "stability", label: "Stability", help: "0 to 1. Higher sounds steadier, lower sounds more expressive.", group: "Voice tuning", path: ["tts", "stability"], kind: "number", min: 0, max: 1, step: 0.01 },
  { key: "similarity", label: "Similarity", help: "0 to 1. How closely the speech sticks to the original voice.", group: "Voice tuning", path: ["tts", "similarity_boost"], kind: "number", min: 0, max: 1, step: 0.01 },
  { key: "llm", label: "Language model", help: "The AI model the agent thinks with. It changes quality, speed and cost.", group: "AI model", path: ["agent", "prompt", "llm"], kind: "llm" },
  { key: "temperature", label: "Creativity (temperature)", help: "0 to 1. Lower keeps the agent closer to the script.", group: "AI model", path: ["agent", "prompt", "temperature"], kind: "number", min: 0, max: 1, step: 0.05 },
];

export const FIELD_BY_KEY = new Map(AGENT_FIELDS.map((f) => [f.key, f]));
export const GROUPS = ["Conversation", "Call timing", "Voice tuning", "AI model"] as const;

type Json = Record<string, unknown>;

/** Reads the editable values out of an agent as ElevenLabs returns it. */
export function readAgentValues(raw: unknown): AgentValues {
  const config = ((raw as Json | null)?.conversation_config ?? {}) as Json;
  const values: AgentValues = {};
  for (const field of AGENT_FIELDS) {
    let at: unknown = config;
    for (const part of field.path) at = (at as Json | null | undefined)?.[part];
    values[field.key] = typeof at === "string" || typeof at === "number" ? at : null;
  }
  return values;
}

/** Builds the smallest update for ElevenLabs: only the fields that change. */
export function buildAgentPatch(changes: AgentValues) {
  const config: Json = {};
  for (const [key, value] of Object.entries(changes)) {
    const field = FIELD_BY_KEY.get(key);
    if (!field) continue;
    let at = config;
    field.path.slice(0, -1).forEach((part) => (at = (at[part] ??= {}) as Json));
    at[field.path[field.path.length - 1]] = value;
  }
  return { conversation_config: config };
}

/** Puts changed values into a stored copy of the agent (used for the sample data). */
export function applyToRaw(raw: unknown, changes: AgentValues) {
  const copy = structuredClone((raw ?? {}) as Json);
  const merge = (into: Json, from: Json) => {
    for (const [key, value] of Object.entries(from)) {
      if (value && typeof value === "object") merge((into[key] ??= {}) as Json, value as Json);
      else into[key] = value;
    }
  };
  merge(copy, buildAgentPatch(changes));
  return copy;
}

export const sameValue = (a: string | number | null | undefined, b: string | number | null | undefined) => (a ?? "") === (b ?? "") || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 1e-9);

/** Checks what was typed into the editor. Returns clean values or a plain-language problem. */
export function parseAgentForm(get: (key: string) => string | null): { values: AgentValues } | { problem: string } {
  const values: AgentValues = {};
  for (const field of AGENT_FIELDS) {
    const text = get(field.key);
    if (text == null) continue;
    if (field.kind === "number") {
      if (text.trim() === "") return { problem: `"${field.label}" needs a number.` };
      const n = Number(text);
      if (!Number.isFinite(n)) return { problem: `"${field.label}" needs a number.` };
      if (field.min != null && n < field.min) return { problem: `"${field.label}" cannot be below ${field.min}.` };
      if (field.max != null && n > field.max) return { problem: `"${field.label}" cannot be above ${field.max}.` };
      values[field.key] = n;
    } else {
      const clean = text.replace(/\r\n/g, "\n");
      if (field.key === "prompt" && clean.trim() === "") return { problem: "The prompt cannot be empty." };
      if ((field.kind === "voice" || field.kind === "llm" || field.kind === "language") && clean.trim() === "") return { problem: `Choose a value for "${field.label}".` };
      values[field.key] = field.kind === "longtext" || field.kind === "text" ? clean : clean.trim();
    }
  }
  return { values };
}
