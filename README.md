# prefill_

A private workspace for CVs, cover letters and answers, plus a Chrome extension that fills application forms.
Design: `docs/prefill-visual-guide.pdf`.

## Run the web app

```sh
brew install tectonic        # LaTeX compiler for the live preview (pdflatex also works)
cd web && npm install
npm run dev                  # http://localhost:3000
```

Data lives in `web/data/` (SQLite + files). Set `PREFILL_DATA_DIR` to move it.

## Load the extension

1. `chrome://extensions` → Developer mode → **Load unpacked** → select `extension/`.
2. In the web app: avatar menu → **AI & extension** → save your API key and model → **Connect extension**.
3. Open an application page → extension popup → **Fill this page**. Review the highlighted fields and submit yourself.

## How the key is handled

The AI key is stored only in the browser (localStorage, or sessionStorage if "remember" is off). The web app and the
extension call the AI provider directly; the server never receives the key. "Connect extension" hands the key to the
extension on-device via `postMessage`.

## Layout

- `web/` – Next.js 16: auth, Profile, Answers, Documents workbench (LaTeX editor, live PDF preview, scoped assistant), settings.
- `extension/` – MV3, no build step: service worker (sync + AI matching), content script (scan/fill), popup.

## Known limits

- No preview line-highlight sync (PDF is an iframe).
- Extension fills text, selects, radios, checkboxes and file inputs; it never ticks consent boxes or submits.
- Auth is email + password with server-side sessions; add HTTPS and rate limiting before exposing it publicly.
