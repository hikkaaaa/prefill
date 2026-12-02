const $ = (id) => document.getElementById(id);
const send = (m) => chrome.runtime.sendMessage(m);

function say(text, ok = false) {
  $("msg").textContent = text;
  $("msg").className = ok ? "msg ok" : "msg";
}

async function render() {
  const s = await send({ type: "status" });
  if (!s.connected) {
    $("state").innerHTML = "Not connected.<br>Open prefill_ → AI &amp; extension → <b>Connect extension</b>.";
    return;
  }
  const bits = [`<b>${s.email}</b>`];
  if (s.documents != null) bits.push(`${s.documents} files · ${s.answers} answers`);
  bits.push(s.hasKey ? `model <b>${s.model}</b>` : "no AI key yet — add one in settings");
  $("state").innerHTML = bits.join("<br>");
  $("fill").disabled = !s.hasKey;
  $("refresh").disabled = false;
}

$("fill").onclick = async () => {
  $("fill").disabled = true;
  $("result").innerHTML = "";
  say("Reading the form and matching your data…", true);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const r = await send({ type: "fill", tabId: tab.id });
  $("fill").disabled = false;
  if (r?.error) return say(r.error);
  say(r.note ?? "Review the highlighted fields, then submit.", true);
  $("result").innerHTML = ["filled", "suggested", "review"]
    .filter((k) => r[k])
    .map((k) => `<span class="chip ${k}">${k === "filled" ? "✓" : k === "suggested" ? "◐" : "!"} ${r[k]} ${k}</span>`)
    .join("");
};

$("refresh").onclick = async () => {
  say("Refreshing…", true);
  const r = await send({ type: "refresh" });
  if (r?.error) return say(r.error);
  say("Up to date.", true);
  render();
};

render();
