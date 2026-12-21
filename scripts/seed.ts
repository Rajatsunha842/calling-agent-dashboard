/**
 * Fills the database with INVENTED sample data so the dashboard can be seen
 * before the real keys are connected.
 *
 * Nothing here is real: the names are random combinations, the phone numbers
 * use a prefix (91 55555) that no Indian mobile number can have, and the
 * emails use example.com.
 *
 * The script refuses to run on a database that holds real synced data unless
 * it is started with --force.
 */
import "./env";
import { eq } from "drizzle-orm";
import { openDatabase } from "../src/db/client";
import * as s from "../src/db/schema";
import type { TranscriptTurn } from "../src/db/schema";

const db = openDatabase();
const force = process.argv.includes("--force");

// ---------- safety check ----------
const mode = db.select().from(s.appConfig).where(eq(s.appConfig.key, "data_mode")).get();
const existingLeads = db.select({ id: s.leads.id }).from(s.leads).limit(1).all().length;
if (!force && ((mode && mode.value !== "sample") || (!mode && existingLeads > 0))) {
  console.error(
    "This database holds real synced data, so the sample data was NOT loaded.\n" +
      "To replace everything with sample data anyway, run: npm run db:seed -- --force",
  );
  process.exit(1);
}

// ---------- small helpers ----------
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20240501);
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const pick = <T>(items: readonly T[]) => items[Math.floor(rand() * items.length)];
function weighted<T>(items: readonly (readonly [T, number])[]): T {
  const total = items.reduce((sum, [, w]) => sum + w, 0);
  let r = rand() * total;
  for (const [item, w] of items) {
    r -= w;
    if (r <= 0) return item;
  }
  return items[items.length - 1][0];
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const now = Date.now();
/** Midnight today in India, as a UTC timestamp. */
const istMidnight = Math.floor((now + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;
/** A moment `daysAgo` days back at the given India clock time. */
const istTime = (daysAgo: number, hour: number, minute: number) =>
  new Date(istMidnight - daysAgo * DAY_MS + (hour * 60 + minute) * 60 * 1000);

// ---------- invented building blocks ----------
const FIRST_NAMES = [
  "Aarav", "Ishita", "Kabir", "Meera", "Rohan", "Sanya", "Dev", "Tara", "Nikhil", "Pooja",
  "Arjun", "Kavya", "Varun", "Neha", "Yash", "Anika", "Manav", "Riya", "Sahil", "Diya",
  "Karan", "Simran", "Aditya", "Tanvi", "Harsh", "Nisha", "Vivek", "Juhi", "Rahul", "Esha",
] as const;
const LAST_NAMES = [
  "Sample", "Demo", "Testwala", "Example", "Placeholder", "Mockani", "Trialkar", "Dummyani",
] as const;

const QUESTIONS = [
  "Q1: What do you do currently?",
  "Q2: What is your main goal?",
  "Q3: Biggest challenge right now?",
  "Q4: When do you want to start?",
  "Q5: Is the budget comfortable?",
] as const;
const ANSWERS = [
  ["Salaried job", "Runs a small business", "Student", "Freelancer", "Between jobs"],
  ["Start a side income", "Grow an existing business", "Switch careers", "Learn the basics"],
  ["Not enough time", "Does not know where to start", "Needs guidance", "Limited funds"],
  ["Right away", "Within a month", "In two to three months", "Not sure yet"],
  ["Yes", "Needs to think about it", "Wants an instalment option", "No"],
] as const;

const SUMMARIES = {
  HOT: [
    "Attended most of the webinar and asked for the payment link. Wants to start right away.",
    "Very interested, confirmed the budget is fine and asked how soon the batch begins.",
    "Clear goal and ready to enrol. Payment link sent during the call.",
  ],
  WARM: [
    "Interested but wants to discuss with family before deciding. Open to a follow-up call.",
    "Liked the webinar, asked about instalments. Needs a few days to decide.",
    "Curious about the programme, has some doubts about timing. Follow up next week.",
  ],
  COLD: [
    "Not interested at the moment. Joined the webinar only out of curiosity.",
    "Says the timing is not right and asked not to be contacted for now.",
    "Could not recall the webinar and ended the call quickly.",
  ],
  CALLBACK: ["Was busy and asked to be called back at a later time."],
} as const;

type LeadStatus = "HOT" | "WARM" | "COLD";

function buildTranscript(kind: LeadStatus | "CALLBACK", name: string, duration: number): TranscriptTurn[] {
  const first = name.split(" ")[0];
  const lines: [TranscriptTurn["role"], string][] = [
    ["agent", `Hello, am I speaking with ${first}? I am calling about the webinar you joined.`],
    ["user", "Yes, speaking."],
  ];
  if (kind === "CALLBACK") {
    lines.push(
      ["agent", "Is this a good time to talk for two minutes?"],
      ["user", "Abhi thoda busy hoon, can you call me later?"],
      ["agent", "Of course. I will call you back at a better time. Thank you!"],
    );
  } else {
    lines.push(
      ["agent", "Thank you for attending. May I ask what you do currently?"],
      ["user", pick(ANSWERS[0]) + "."],
      ["agent", "Got it. And what is the main goal you had in mind when you joined?"],
      ["user", pick(ANSWERS[1]) + "."],
      ["agent", "What would you say is the biggest challenge right now?"],
      ["user", pick(ANSWERS[2]) + "."],
    );
    if (kind === "HOT") {
      lines.push(
        ["agent", "The programme covers exactly that. When would you like to start?"],
        ["user", "Jaldi se jaldi. Can you send me the payment link?"],
        ["agent", "Certainly, I am sending the link to your phone now. Anything else I can help with?"],
        ["user", "No, that is all. Thank you."],
      );
    } else if (kind === "WARM") {
      lines.push(
        ["agent", "The programme covers exactly that. Would you like to enrol in the next batch?"],
        ["user", "I am interested, but I need to talk to my family first."],
        ["agent", "That makes sense. Shall I check back with you in a few days?"],
        ["user", "Yes, that works."],
      );
    } else {
      lines.push(
        ["agent", "Would you like to hear how the programme can help with that?"],
        ["user", "Not right now, I am not interested."],
        ["agent", "No problem at all. Thank you for your time."],
      );
    }
  }
  const step = duration / (lines.length + 1);
  return lines.map(([role, message], i) => ({
    role,
    message,
    timeInCallSecs: Math.round(i * step),
  }));
}

/** Hours with a better chance of the phone being picked up. */
const ANSWERED_HOURS = [[9, 2], [10, 4], [11, 7], [12, 6], [13, 3], [14, 2], [15, 3], [16, 4], [17, 6], [18, 9], [19, 10], [20, 7]] as const;
const MISSED_HOURS = [[9, 6], [10, 5], [11, 4], [12, 4], [13, 7], [14, 8], [15, 7], [16, 5], [17, 4], [18, 3], [19, 3], [20, 4]] as const;

// ---------- build everything ----------
const syncedAt = new Date(now);

/** A stand-in for the settings ElevenLabs returns for an agent, so the editor can be tried. */
const sampleAgentConfig = (id: string, name: string, prompt: string, firstMessage: string, voiceId: string, language: string) => ({
  agent_id: id,
  name,
  tags: ["Sample"],
  conversation_config: {
    agent: { first_message: firstMessage, language, prompt: { prompt, llm: "sample-model", temperature: 0.3 } },
    tts: { voice_id: voiceId, model_id: "sample-voice-model", speed: 1, stability: 0.5, similarity_boost: 0.75 },
    turn: { turn_timeout: 7, silence_end_call_timeout: 25 },
    conversation: { max_duration_seconds: 420 },
  },
});

const agentRows: (typeof s.agents.$inferInsert)[] = [
  {
    id: "agent_sample_hindi",
    name: "Webinar Follow-up (Hindi)",
    prompt:
      "You are a friendly caller following up with people who attended a webinar. Speak in simple Hindi mixed with English. Ask the five qualifying questions, answer doubts briefly, and offer the payment link only when the person is clearly interested.",
    firstMessage: "Namaste! Main webinar team se bol rahi hoon. Kya abhi do minute baat ho sakti hai?",
    voiceId: "voice_sample_01",
    language: "hi",
    llm: "sample-model",
    tags: ["Sample"],
    raw: {},
    syncedAt,
  },
  {
    id: "agent_sample_english",
    name: "Webinar Follow-up (English)",
    prompt:
      "You are a friendly caller following up with people who attended a webinar. Speak in clear, simple English. Ask the five qualifying questions, answer doubts briefly, and offer the payment link only when the person is clearly interested.",
    firstMessage: "Hello! I am calling from the webinar team. Do you have two minutes to talk?",
    voiceId: "voice_sample_05",
    language: "en",
    llm: "sample-model",
    tags: ["Sample"],
    raw: {},
    syncedAt,
  },
];
for (const row of agentRows) row.raw = sampleAgentConfig(row.id, row.name, row.prompt ?? "", row.firstMessage ?? "", row.voiceId ?? "", row.language ?? "en");

const VOICE_NAMES = ["Asha", "Vikram", "Leela", "Kiran", "Maya", "Rishi", "Zoya", "Omkar", "Nora", "Ethan", "Priya", "Sameer"];
const voiceRows: (typeof s.voices.$inferInsert)[] = VOICE_NAMES.map((name, i) => {
  const hindi = i % 3 !== 1;
  return {
    id: `voice_sample_${String(i + 1).padStart(2, "0")}`,
    name: `${name} (sample)`,
    category: "premade",
    language: hindi ? "hi" : "en",
    accent: hindi ? "Indian" : pick(["Indian", "British", "American"]),
    labels: {
      gender: i % 2 === 0 ? "female" : "male",
      age: pick(["young", "middle aged"]),
      use_case: pick(["conversational", "customer support", "narration"]),
    },
    previewUrl: null,
    favourite: i === 0 || i === 4,
    syncedAt,
  };
});

const settingRows: (typeof s.sheetSettings.$inferInsert)[] = (
  [
    ["calling_enabled", "yes", "yes = the sheet starts calls by itself. no = it only collects results."],
    ["only_allowed_numbers", "no", "yes = call only the test numbers."],
    ["calls_per_run", "5", "How many calls may be running at the same time."],
    ["max_attempts", "3", "How many times to try a person who does not pick up."],
    ["retry_after_minutes", "120", "Wait this long before trying the same person again."],
    ["call_start_hour", "9", "Calls start from this hour (24-hour clock, India time)."],
    ["call_end_hour", "21", "No new calls from this hour."],
    ["agent_id", "agent_sample_hindi", "The ElevenLabs agent that makes the calls."],
  ] as const
).map(([key, value, description]) => ({ key, value, description, syncedAt }));

const leadRows: (typeof s.leads.$inferInsert)[] = [];
const callRows: (typeof s.calls.$inferInsert)[] = [];
const answerRows: (typeof s.callAnswers.$inferInsert)[] = [];
const followUpRows: (typeof s.followUps.$inferInsert)[] = [];
const sheetCallRows: (typeof s.sheetCalls.$inferInsert)[] = [];
const paymentRows: (typeof s.payments.$inferInsert)[] = [];

const LEAD_COUNT = 320;
let callCounter = 0;

for (let i = 1; i <= LEAD_COUNT; i++) {
  const leadId = `L${String(i).padStart(4, "0")}`;
  const name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
  const phone = `9155555${String(i).padStart(5, "0")}`;
  const email = `lead${i}@example.com`;
  const agentId = rand() < 0.7 ? agentRows[0].id : agentRows[1].id;
  const addedDaysAgo = int(1, 29);

  const status = weighted([
    ["DONE", 52], ["NEW", 15], ["RETRY", 10], ["HOLD", 8],
    ["CALLBACK", 6], ["NO_ANSWER", 5], ["DNC", 3], ["CALLING", 1],
  ] as const);

  const lead: typeof s.leads.$inferInsert = {
    leadId,
    name,
    phone,
    email,
    webinarMinutes: int(5, 90),
    consent: "YES",
    status,
    attempts: 0,
    sheetRow: i + 3,
    firstSeenAt: istTime(addedDaysAgo, 8, 0),
    syncedAt,
  };

  const addCall = (daysAgo: number, kind: "missed" | "failed" | LeadStatus | "CALLBACK") => {
    callCounter++;
    const conversationId = `conv_sample_${String(callCounter).padStart(5, "0")}`;
    const answered = kind !== "missed" && kind !== "failed";
    const hour = weighted(answered ? ANSWERED_HOURS : MISSED_HOURS);
    const startedAt = istTime(daysAgo, hour, int(0, 59));
    const duration =
      kind === "missed" ? int(18, 32)
      : kind === "failed" ? 0
      : kind === "CALLBACK" ? int(20, 45)
      : kind === "HOT" ? int(150, 290)
      : kind === "WARM" ? int(90, 220)
      : int(30, 110);
    const leadStatus = kind === "HOT" || kind === "WARM" || kind === "COLD" ? kind : null;
    const summary = answered ? pick(SUMMARIES[kind as keyof typeof SUMMARIES]) : null;
    const transcript = answered ? buildTranscript(kind as LeadStatus | "CALLBACK", name, duration) : [];
    const answers = QUESTIONS.map((question, q) => ({ question, answer: pick(ANSWERS[q]) }));

    const credits = answered ? Math.round((duration / 60) * int(380, 460)) : 0;
    const llmCredits = answered ? Math.round(credits * 0.03) : 0;
    callRows.push({
      conversationId,
      agentId,
      agentName: agentRows.find((a) => a.id === agentId)?.name,
      phone,
      direction: "outbound",
      startedAt,
      durationSecs: answered ? duration : 0,
      // Calls that nobody picks up stay "initiated" in ElevenLabs.
      status: answered ? "done" : kind === "failed" ? "failed" : "initiated",
      callResult: answered ? "answered" : null,
      outcome: answered ? "answered" : kind === "failed" ? "failed" : "no_answer",
      terminationReason: answered ? pick(["end_call tool was called.", "Client disconnected: 1000"]) : null,
      callSuccessful: leadStatus ? "success" : "unknown",
      messageCount: transcript.length,
      leadStatus,
      credits,
      llmCredits,
      callCredits: credits - llmCredits,
      summary,
      summaryTitle: summary ? summary.split(".")[0] : null,
      dataCollection: leadStatus ? { lead_status: leadStatus, industry: answers[0].answer, do_not_call: false } : {},
      evaluation: answered ? { ai_disclosure: "success" } : {},
      transcript,
      hasAudio: answered,
      detailFetchedAt: answered ? syncedAt : null,
      syncedAt,
    });

    sheetCallRows.push({
      rowKey: conversationId,
      dateTime: startedAt,
      leadId,
      phone,
      durationSec: duration,
      result: answered ? "answered" : "not answered",
      leadStatus: leadStatus ?? (kind === "CALLBACK" ? "CALLBACK" : null),
      summary,
      conversationId,
      fields: leadStatus ? { industry: answers[0].answer, objection: answers[2].answer } : {},
      sheetRow: callCounter + 3,
      syncedAt,
    });

    if (leadStatus) {
      answerRows.push({
        serial: answerRows.length + 1,
        date: startedAt,
        name,
        email,
        phone,
        status: leadStatus,
        answers,
        note: leadStatus === "WARM" ? "Follow up in a few days" : "",
        recordingLink: null,
        syncedAt,
      });
    }

    lead.attempts = (lead.attempts ?? 0) + 1;
    lead.lastCall = startedAt;
    lead.conversationId = conversationId;
    if (summary) lead.summary = summary;
    return startedAt;
  };

  if (status === "DONE") {
    const leadStatus = weighted([["HOT", 18], ["WARM", 37], ["COLD", 45]] as const);
    const missedFirst = weighted([[0, 60], [1, 30], [2, 10]] as const);
    const lastDay = int(0, Math.max(0, addedDaysAgo - 1));
    for (let m = missedFirst; m > 0; m--) addCall(Math.min(addedDaysAgo, lastDay + m), "missed");
    addCall(lastDay, leadStatus);
    lead.leadStatus = leadStatus;
    if (leadStatus === "HOT") {
      const paid = rand() < 0.4;
      lead.linkSent = "yes";
      lead.paymentStatus = paid ? "paid" : "pending";
      paymentRows.push({
        rowKey: `plink_sample_${leadId}`,
        created: lead.lastCall,
        linkId: `plink_sample_${leadId}`,
        phone,
        amountRs: 4999,
        status: paid ? "paid" : "created",
        paidAt: paid ? new Date(lead.lastCall!.getTime() + int(5, 600) * 60 * 1000) : null,
        gateway: "sample",
        sheetRow: paymentRows.length + 2,
        syncedAt,
      });
    }
  } else if (status === "RETRY" || status === "NO_ANSWER") {
    const tries = status === "NO_ANSWER" ? 3 : int(1, 2);
    const lastDay = int(0, 3);
    for (let m = tries; m > 0; m--) addCall(lastDay + m - 1, rand() < 0.12 ? "failed" : "missed");
    if (status === "RETRY") lead.nextCallTime = new Date(now + int(10, 180) * 60 * 1000);
  } else if (status === "CALLBACK") {
    addCall(int(0, 4), "CALLBACK");
    // A mix of overdue, due today and upcoming callbacks.
    // In real sheets the callback is often free text, so half of these are text only.
    lead.leadStatus = "CALLBACK";
    if (rand() < 0.5) {
      lead.callbackText = pick(["4:00 p.m.", "tomorrow morning", "after 6 pm", "Sunday"]);
    } else {
      const offsetHours = weighted([[-int(3, 40), 3], [int(1, 6), 4], [int(20, 70), 3]] as const);
      lead.callbackTime = new Date(now + offsetHours * 60 * 60 * 1000);
      lead.nextCallTime = lead.callbackTime;
    }
  } else if (status === "DNC") {
    addCall(int(1, 10), "COLD");
    lead.leadStatus = "COLD";
    lead.summary = "Asked not to be called again.";
  } else if (status === "CALLING") {
    lead.attempts = 1;
  }

  leadRows.push(lead);
}

const FOLLOW_UP_QUESTIONS = [
  ["Is there an EMI option for the fee?", "PRICING"],
  ["Will recordings be available if I miss a class?", "PROGRAMME"],
  ["Can I get a GST invoice?", "BILLING"],
  ["Is there a refund policy?", "PRICING"],
  ["Do you provide a certificate at the end?", "PROGRAMME"],
  ["Can my business partner join on the same seat?", "PROGRAMME"],
  ["Is there a weekend batch?", "SCHEDULE"],
] as const;
const answeredLeads = leadRows.filter((l) => l.leadStatus && l.leadStatus !== "COLD");
for (let i = 0; i < 14; i++) {
  const lead = pick(answeredLeads);
  const [question, type] = pick(FOLLOW_UP_QUESTIONS);
  const open = i < 8;
  followUpRows.push({
    date: lead.lastCall ?? syncedAt,
    leadId: lead.leadId,
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    question,
    type,
    status: open ? "OPEN" : "ANSWERED",
    answeredBy: open ? null : "Team (sample)",
    answer: open ? null : "Shared the details with the lead over a message.",
    syncedAt,
  });
}

// ---------- write it all in one go ----------
db.transaction((tx) => {
  for (const table of [s.calls, s.callAnswers, s.followUps, s.leads, s.teamLeads, s.sheetSettings, s.sheetCalls, s.payments, s.agents, s.agentDrafts, s.agentVersions, s.voices, s.subscription, s.syncRuns]) {
    tx.delete(table).run();
  }
  const chunk = <T>(rows: T[], size = 200) =>
    Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));

  tx.insert(s.agents).values(agentRows).run();
  tx.insert(s.voices).values(voiceRows).run();
  tx.insert(s.subscription)
    .values({
      id: 1,
      tier: "sample",
      status: "active",
      creditsUsed: Math.round(callRows.reduce((sum, c) => sum + (c.credits ?? 0), 0)),
      creditsLimit: 600_000,
      resetsAt: new Date(now + 12 * DAY_MS),
      billingPeriod: "monthly_period",
      syncedAt,
    })
    .run();
  tx.insert(s.sheetSettings).values(settingRows).run();
  for (const part of chunk(leadRows)) tx.insert(s.leads).values(part).run();
  for (const part of chunk(callRows, 100)) tx.insert(s.calls).values(part).run();
  for (const part of chunk(answerRows, 100)) tx.insert(s.callAnswers).values(part).run();
  for (const part of chunk(sheetCallRows, 100)) tx.insert(s.sheetCalls).values(part).run();
  if (paymentRows.length) tx.insert(s.payments).values(paymentRows).run();
  tx.insert(s.followUps).values(followUpRows).run();
  tx.insert(s.syncRuns)
    .values({ source: "sample", startedAt: syncedAt, finishedAt: syncedAt, ok: true, message: "Sample data loaded" })
    .run();
  tx.insert(s.appConfig)
    .values({ key: "data_mode", value: "sample" })
    .onConflictDoUpdate({ target: s.appConfig.key, set: { value: "sample" } })
    .run();
});

console.log(
  `Sample data loaded: ${leadRows.length} leads, ${callRows.length} calls, ` +
    `${answerRows.length} call answers, ${followUpRows.length} follow-ups, ` +
    `${paymentRows.length} payments, ${agentRows.length} agents, ${voiceRows.length} voices.`,
);
