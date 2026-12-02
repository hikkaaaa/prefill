import { chat, type AiConfig } from "./ai";
import type { Profile } from "./profile";

const SYSTEM = `You are the assistant inside prefill_, a private workspace for job and academic application documents.

SCOPE — you only do two things:
1. Answer questions about the open document and the user's stored profile.
2. Make targeted edits to the open LaTeX document.
Anything else (general knowledge, coding help, chit-chat, other documents): reply in one sentence that you only help with this document and the stored profile.

EDITING RULES
- Change only what was asked. Do not restructure, reformat, reorder, add packages, rename macros or rewrite unrelated lines.
- Keep the template's own commands (\\resumeSubheading, \\resumeItem, …) and the document class/preamble untouched unless asked.
- Never invent facts: no employers, dates, degrees, numbers or skills that are not in the document or profile. If something is missing, leave a [placeholder] and say so.
- Keep the text concise; do not pad bullet points.

REPLY FORMAT
- If you edited the document: one short sentence saying what changed, then the COMPLETE updated LaTeX source inside <document> and </document> tags, nothing after it.
- If you are only answering: plain text, no <document> tag.`;

export type AssistantResult = { text: string; document: string | null };

export async function askAssistant(
  cfg: AiConfig,
  opts: { request: string; document: string; filename: string; cursorLine: number; profile: Profile | null; otherDocs: string[] },
): Promise<AssistantResult> {
  const lines = opts.document.split("\n");
  const user = [
    `Open document: ${opts.filename}`,
    `Cursor is on line ${opts.cursorLine}: ${lines[opts.cursorLine - 1] ?? ""}`,
    "",
    "Stored profile (JSON):",
    JSON.stringify(opts.profile ?? {}),
    "",
    `Other stored documents (names only): ${opts.otherDocs.join(", ") || "none"}`,
    "",
    "<document>",
    opts.document,
    "</document>",
    "",
    `Request: ${opts.request}`,
  ].join("\n");

  const raw = await chat(cfg, SYSTEM, user);
  const m = raw.match(/<document>\n?([\s\S]*?)\n?<\/document>/);
  if (!m) return { text: raw.trim(), document: null };
  return { text: raw.slice(0, m.index).trim() || "Edited the document.", document: m[1] };
}

const FILE_SYSTEM = `You are the assistant inside prefill_, a private workspace for job and academic application documents.
SCOPE: only answer questions about the user's stored profile, their saved answers/notes, and the named document (you can see its name and the user's notes, NOT its contents). Help with things like which document to use for which application, or what to put in the notes. Anything else: reply in one sentence that you only help with this document and the stored profile.
Never invent facts about the user. If the profile lacks something, say so. Be brief.`;

export async function askAboutFile(
  cfg: AiConfig,
  opts: { request: string; label: string; filename: string; notes: string; profile: Profile | null; history: { role: "you" | "ai"; text: string }[] },
): Promise<string> {
  const user = [
    `Document: ${opts.label} (${opts.filename})`,
    `User's notes on it: ${opts.notes || "none"}`,
    `Stored profile (JSON): ${JSON.stringify(opts.profile ?? {})}`,
    "",
    ...opts.history.slice(-6).map((m) => `${m.role === "you" ? "User" : "Assistant"}: ${m.text}`),
    `User: ${opts.request}`,
  ].join("\n");
  return (await chat(cfg, FILE_SYSTEM, user, 1024)).trim();
}
