/**
 * Bring-your-own-key AI client. Runs in the browser: the key lives in this browser's storage
 * and requests go straight to the provider. The prefill_ server never sees the key.
 */
export type AiConfig = {
  provider: "anthropic" | "openai";
  model: string;
  apiKey: string;
  /** OpenAI-compatible endpoint root (OpenRouter, local servers…). Ignored for Anthropic. */
  baseUrl?: string;
};

const KEY = "prefill:ai";

export const DEFAULTS: Record<AiConfig["provider"], { model: string; models: string[]; baseUrl: string }> = {
  anthropic: {
    model: "claude-sonnet-5-5",
    models: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
    baseUrl: "https://api.anthropic.com",
  },
  openai: { model: "gpt-4o-mini", models: ["gpt-4o-mini", "gpt-4o"], baseUrl: "https://api.openai.com/v1" },
};

/** Where the key is kept: "local" survives restarts, "session" dies with the tab. */
export function loadAiConfig(): (AiConfig & { remember: boolean }) | null {
  try {
    const local = localStorage.getItem(KEY);
    const raw = local ?? sessionStorage.getItem(KEY);
    if (!raw) return null;
    return { ...(JSON.parse(raw) as AiConfig), remember: !!local };
  } catch {
    return null;
  }
}

export function saveAiConfig(cfg: AiConfig, remember: boolean) {
  const raw = JSON.stringify(cfg);
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
    (remember ? localStorage : sessionStorage).setItem(KEY, raw);
  } catch {}
}

export function clearAiConfig() {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {}
}

export function maskKey(key: string) {
  return key.length <= 4 ? "••••" : `${key.slice(0, 3)}••••••••••••${key.slice(-4)}`;
}

export async function chat(cfg: AiConfig, system: string, user: string, maxTokens = 8192): Promise<string> {
  if (cfg.provider === "anthropic") {
    const res = await fetch(`${(cfg.baseUrl || DEFAULTS.anthropic.baseUrl).replace(/\/$/, "")}/v1/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": cfg.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message ?? `Anthropic error ${res.status}`);
    return (data.content as { type: string; text?: string }[]).filter((b) => b.type === "text").map((b) => b.text).join("");
  }
  const res = await fetch(`${(cfg.baseUrl || DEFAULTS.openai.baseUrl).replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? `Provider error ${res.status}`);
  return data.choices?.[0]?.message?.content ?? "";
}

/** Messages exchanged with the browser extension's bridge content script. */
export function postToExtension(type: "connect" | "sync", payload: unknown) {
  window.postMessage({ source: "prefill-web", type, payload }, window.location.origin);
}

export type ChatMsg = { role: "user" | "assistant"; text: string; pdfB64?: string };

/** Multi-turn chat. `pdfB64` on a user message attaches a PDF (Anthropic only). */
export async function chatMulti(cfg: AiConfig, system: string, msgs: ChatMsg[], maxTokens = 8192): Promise<string> {
  if (cfg.provider === "anthropic") {
    const res = await fetch(`${(cfg.baseUrl || DEFAULTS.anthropic.baseUrl).replace(/\/$/, "")}/v1/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": cfg.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: maxTokens,
        system,
        messages: msgs.map((m) => ({
          role: m.role,
          content: m.pdfB64
            ? [
                { type: "document", source: { type: "base64", media_type: "application/pdf", data: m.pdfB64 } },
                { type: "text", text: m.text },
              ]
            : m.text,
        })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message ?? `Anthropic error ${res.status}`);
    return (data.content as { type: string; text?: string }[]).filter((b) => b.type === "text").map((b) => b.text).join("");
  }
  if (msgs.some((m) => m.pdfB64)) throw new Error("Reading PDFs needs an Anthropic model. Paste the text instead, or switch provider in settings.");
  const res = await fetch(`${(cfg.baseUrl || DEFAULTS.openai.baseUrl).replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ model: cfg.model, messages: [{ role: "system", content: system }, ...msgs.map((m) => ({ role: m.role, content: m.text }))] }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? `Provider error ${res.status}`);
  return data.choices?.[0]?.message?.content ?? "";
}
