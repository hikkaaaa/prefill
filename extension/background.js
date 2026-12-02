import { chat } from "./ai.js";

const get = (keys) => chrome.storage.local.get(keys);

const SYSTEM = `You fill job, internship and academic application forms for the user. You receive the form's fields and the user's stored data (profile, answers, documents).
Return ONLY a JSON array, no prose. One item per field you can address:
{"id": string, "status": "filled" | "suggested" | "review", "value": string | boolean | null, "doc": string | null}

status:
- "filled": the value comes straight from the profile or answers (verbatim, or trivially reformatted: splitting a name, changing a date format).
- "suggested": open-ended question you answered by adapting the user's stored answers/profile. Keep it faithful; never invent facts, employers, dates or numbers.
- "review": no reliable stored data, OR a decision only the user should make (consent/terms, legal declarations, diversity/EEO, salary, visa/sponsorship if not stored). value = null.

rules:
- select / radio: value must be exactly one of the field's option texts. checkbox: true or false (never tick consent or terms boxes — use "review").
- file inputs: set "doc" to the id of the best stored document for that field (CV vs cover letter, matching role in the label if any); value = null. If nothing fits, "review".
- Skip things that are not application questions (search boxes, newsletter, captcha, cookie banners).
- Fields marked "prefilled" already have content: skip them.
- Never fabricate. When unsure, use "review".`;

async function bundle(force) {
  const s = await get(["origin", "token", "bundle", "bundleAt"]);
  if (!s.origin || !s.token) throw new Error("Not connected. Open prefill_ → AI & extension → Connect extension.");
  if (!force && s.bundle && Date.now() - (s.bundleAt || 0) < 60_000) return s.bundle;
  const res = await fetch(`${s.origin}/api/extension/bundle`, { headers: { authorization: `Bearer ${s.token}` } });
  if (res.status === 401) {
    await chrome.storage.local.remove(["token", "bundle"]);
    throw new Error("Session expired. Reconnect from prefill_ settings.");
  }
  if (!res.ok) throw new Error(`Could not reach prefill_ (${res.status}).`);
  const b = await res.json();
  await chrome.storage.local.set({ bundle: b, bundleAt: Date.now() });
  return b;
}

async function status() {
  const s = await get(["origin", "token", "email", "ai", "bundle"]);
  return {
    connected: !!(s.origin && s.token),
    origin: s.origin ?? null,
    email: s.email ?? null,
    model: s.ai?.model ?? null,
    hasKey: !!s.ai?.apiKey,
    documents: s.bundle?.documents?.length ?? null,
    answers: s.bundle?.answers?.length ?? null,
  };
}

async function frames(tabId) {
  try {
    const all = await chrome.webNavigation.getAllFrames({ tabId });
    return (all ?? []).filter((f) => /^https?:/.test(f.url)).map((f) => f.frameId);
  } catch {
    return [0];
  }
}

async function fillTab(tabId) {
  const s = await get(["ai", "origin"]);
  if (!s.ai?.apiKey) throw new Error("No AI key. Add one in prefill_ settings and press Connect extension.");
  const data = await bundle(false);

  // 1. scan every frame
  const ids = await frames(tabId);
  const fields = [];
  for (const frameId of ids) {
    try {
      const r = await chrome.tabs.sendMessage(tabId, { type: "scan" }, { frameId });
      for (const f of r?.fields ?? []) fields.push({ ...f, id: `${frameId}:${f.id}`, frameId });
    } catch {}
  }
  if (!fields.length) return { filled: 0, suggested: 0, review: 0, note: "No form fields found on this page." };

  // 2. ask the model
  const user = JSON.stringify({
    fields: fields.map(({ frameId, ...f }) => f),
    profile: data.profile,
    answers: data.answers.map((a) => ({ question: a.question, answer: a.answer })),
    documents: data.documents.map((d) => ({ id: d.id, label: d.label, kind: d.kind })),
  });
  const raw = await chat(s.ai, SYSTEM, user);
  const a = raw.indexOf("[");
  const b = raw.lastIndexOf("]");
  let plan;
  try {
    plan = JSON.parse(raw.slice(a, b + 1));
  } catch {
    throw new Error("The model returned an unreadable answer. Try again.");
  }

  // 3. resolve files, then apply per frame
  const byFrame = new Map();
  for (const item of plan) {
    const f = fields.find((x) => x.id === item.id);
    if (!f) continue;
    if (item.doc && f.type === "file") {
      const res = await fetch(`${s.origin}/api/documents/${item.doc}/file`, {
        headers: { authorization: `Bearer ${(await get("token")).token}` },
      });
      if (res.ok) {
        const doc = data.documents.find((d) => d.id === item.doc);
        const buf = new Uint8Array(await res.arrayBuffer());
        let bin = "";
        for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        const cd = res.headers.get("content-disposition") || "";
        const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? doc?.filename ?? "document.pdf";
        item.file = { name, mime: res.headers.get("content-type") || "application/pdf", b64: btoa(bin) };
      } else item.status = "review";
    }
    const local = { ...item, id: f.id.split(":").slice(1).join(":") };
    if (!byFrame.has(f.frameId)) byFrame.set(f.frameId, []);
    byFrame.get(f.frameId).push(local);
  }
  const totals = { filled: 0, suggested: 0, review: 0 };
  for (const [frameId, items] of byFrame) {
    try {
      const r = await chrome.tabs.sendMessage(tabId, { type: "apply", items }, { frameId });
      for (const k of Object.keys(totals)) totals[k] += r?.[k] ?? 0;
    } catch {}
  }
  return totals;
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  (async () => {
    switch (msg.type) {
      case "status":
        return status();
      case "refresh":
        await bundle(true);
        return status();
      case "fill":
        return fillTab(msg.tabId);
      case "bridge": {
        // Messages relayed from the prefill_ website by the content script.
        const s = await get(["origin"]);
        const p = msg.payload ?? {};
        if (msg.kind === "connect") {
          await chrome.storage.local.set({ origin: p.origin, token: p.token, email: p.email, ai: p.ai ?? null, bundle: null });
          await bundle(true).catch(() => {});
          return { ok: true };
        }
        if (msg.kind === "sync" && s.origin === msg.origin) {
          await chrome.storage.local.set({ ai: p.ai ?? null });
          return { ok: true };
        }
        return { ok: false };
      }
      case "storedOrigin":
        return (await get(["origin"])).origin ?? null;
    }
  })()
    .then(respond)
    .catch((e) => respond({ error: e.message }));
  return true;
});
