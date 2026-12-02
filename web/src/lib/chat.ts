import { COVER_LETTER_TEMPLATE, JAKE_TEMPLATE } from "./template";
import type { Profile } from "./profile";

export type Mode = "general" | "tailor_cv" | "tailor_letter" | "convert" | "message";

export const MODES: { id: Mode; label: string; hint: string; starters: string[] }[] = [
  {
    id: "tailor_cv",
    label: "Tailor CV",
    hint: "Paste a job description. Pick a base CV to adapt.",
    starters: ["Tailor my CV to this job:\n\n", "Which of my experience should I put first for this role?"],
  },
  {
    id: "tailor_letter",
    label: "Cover letter",
    hint: "Paste a job description. I write a cover letter from your profile.",
    starters: ["Write a cover letter for this role:\n\n", "Write a short cover letter for an internship at "],
  },
  {
    id: "convert",
    label: "Convert to LaTeX",
    hint: "Paste an old CV or letter, or attach a PDF. I rebuild it in the template.",
    starters: ["Convert this into the Jake’s Resume template:\n\n", "Convert the attached PDF into LaTeX."],
  },
  {
    id: "message",
    label: "Quick message",
    hint: "Recruiter emails, follow-ups, LinkedIn notes.",
    starters: ["Write a short follow-up email after my interview at ", "Write a LinkedIn message to a recruiter at "],
  },
  {
    id: "general",
    label: "Ask anything",
    hint: "Questions about your profile, answers and documents.",
    starters: ["What is missing from my profile?", "Which of my documents should I send to a backend role?"],
  },
];

const BASE = `You are the assistant inside prefill_, a private workspace for job, internship and academic applications. You help only with that: the user's profile, saved answers, documents, application messages and CV/cover-letter content. Anything else: say in one sentence that you only help with applications.

RULES
- Use only facts from the user's profile, saved answers, documents or what they paste. Never invent employers, dates, degrees, grades, skills or numbers. If something needed is missing, leave a [placeholder] and tell the user what is missing.
- Be concise. No filler, no flattery.
- Write in the language of the job posting or message the user gives you, unless told otherwise.

OUTPUT FORMATS (the app turns these into buttons, so use them exactly)
- A complete LaTeX document the user can save: <document kind="cv" title="CV – Role">…full LaTeX source…</document> (kind is "cv" or "cover_letter"). Put one short sentence before it saying what you did. Nothing after it except at most one sentence on what to check.
- A reusable answer for the user's answer bank: <answer question="The question">…answer text…</answer>
- Everything else (messages, emails, advice): plain text.
LaTeX must compile: escape & % $ # _ in text, keep the template's preamble and macros unchanged, no extra packages.`;

const MODE_TEXT: Record<Mode, string> = {
  general: "MODE: general questions about the user's workspace.",
  tailor_cv:
    "MODE: tailor a CV to a job. Start from the base CV given below (or the template if none). Reorder and reword to match the posting's keywords, drop the least relevant bullets if space is tight, keep it to one page. Do not add anything the user has not done. Reply with a <document kind=\"cv\"> block.",
  tailor_letter:
    "MODE: write a cover letter for the job the user describes, from their profile and CV. Three short paragraphs: why this role/organisation, two or three concrete matches, close. Use the cover-letter template. Reply with a <document kind=\"cover_letter\"> block.",
  convert:
    "MODE: convert the user's pasted text or attached PDF into LaTeX using the template below. Keep every fact and its wording; only change structure. Pick the closest template (CV or cover letter). Reply with a <document> block.",
  message:
    "MODE: write short application messages (emails, follow-ups, LinkedIn notes). Under 120 words unless asked, direct and polite, in the user's voice. Plain text; include a subject line for emails.",
};

export type Ctx = {
  profile: Profile | null;
  answers: { question: string; answer: string }[];
  docs: { label: string; kind: string }[];
  base?: { label: string; content: string } | null;
};

export function buildSystem(mode: Mode, ctx: Ctx): string {
  const parts = [BASE, MODE_TEXT[mode]];
  parts.push(`USER PROFILE (JSON):\n${JSON.stringify(ctx.profile ?? {})}`);
  if (ctx.answers.length) parts.push(`SAVED ANSWERS:\n${ctx.answers.map((a) => `Q: ${a.question}\nA: ${a.answer}`).join("\n\n")}`);
  parts.push(`STORED DOCUMENTS (names only): ${ctx.docs.map((d) => `${d.label} [${d.kind}]`).join(", ") || "none"}`);
  if (ctx.base) parts.push(`BASE DOCUMENT "${ctx.base.label}" (LaTeX source):\n${ctx.base.content}`);
  if (mode === "convert" || (mode === "tailor_cv" && !ctx.base)) parts.push(`CV TEMPLATE (Jake's Resume):\n${JAKE_TEMPLATE}`);
  if (mode === "convert" || mode === "tailor_letter") parts.push(`COVER LETTER TEMPLATE:\n${COVER_LETTER_TEMPLATE}`);
  return parts.join("\n\n");
}

export type Segment =
  | { type: "text"; text: string }
  | { type: "document"; kind: "cv" | "cover_letter"; title: string; content: string }
  | { type: "answer"; question: string; text: string };

export function parseReply(raw: string): Segment[] {
  const re = /<document kind="(cv|cover_letter)" title="([^"]*)">\n?([\s\S]*?)\n?<\/document>|<answer question="([^"]*)">\n?([\s\S]*?)\n?<\/answer>/g;
  const out: Segment[] = [];
  let last = 0;
  for (const m of raw.matchAll(re)) {
    if (m.index! > last) out.push({ type: "text", text: raw.slice(last, m.index) });
    if (m[1]) out.push({ type: "document", kind: m[1] as "cv" | "cover_letter", title: m[2], content: m[3] });
    else out.push({ type: "answer", question: m[4], text: m[5] });
    last = m.index! + m[0].length;
  }
  if (last < raw.length) out.push({ type: "text", text: raw.slice(last) });
  return out.filter((s) => s.type !== "text" || s.text.trim());
}
