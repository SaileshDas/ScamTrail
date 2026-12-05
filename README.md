# ScamTrail

**Pause before you pay, click, or reply.** ScamTrail checks suspicious messages, explains the warning signs, and connects them to earlier messages that may be part of the same scam.

> Built for scam approaches commonly reported in India. ScamTrail is a safety aid, not a guarantee that a message is safe or a substitute for official advice.

## Screenshots

| Check a message | Risk assessment |
| --- | --- |
| ![ScamTrail message checker](screenshots/message-checker.jpeg) | ![ScamTrail risk assessment](screenshots/risk-result.jpeg) |

| Scam route and highlighted signals | Earlier linked messages |
| --- | --- |
| ![ScamTrail scam route and message signals](screenshots/scam-route.jpeg) | ![ScamTrail earlier linked messages](screenshots/earlier-messages.jpeg) |

| Reporting options |
| --- |
| ![ScamTrail reporting options](screenshots/report-options.jpeg) |

## What it does

- **Checks pasted text and links** with a local rules engine that looks for urgency, impersonation, credential and payment requests, suspicious links, remote-access apps, APK downloads, and other known signals.
- **Explains the result** with a risk level, highlighted evidence, a scam pattern, what the sender may ask next, and a practical next step.
- **Connects related messages** saved in this browser. Trails can link on shared phone numbers, UPI IDs, or non-official domains within 14 days, and on selected contextual patterns within 72 hours.
- **Reads screenshots on your device** using English OCR. PNG, JPEG, and WebP images up to 5 MB are supported.
- **Accepts shared content** through the Android share sheet when installed as a Progressive Web App (PWA).
- **Offers an optional Gemini assessment.** The local rules result appears first; AI may raise the risk or refine the classification, but cannot lower the local score. Recommended actions come from built-in playbooks.

## Try the example

Choose **See an example** in the app to load a sample courier-to-fake-police message chain. The sample is saved locally so you can see how trail linking works. Use **Remove sample messages** to clear the sample entries.

## Privacy and data

- No account or application database is required. Message history is stored in this browser's IndexedDB and can be removed with **Delete my history**. Clearing browser site data also removes it.
- ScamTrail redacts detected personal details—such as phone numbers, UPI IDs, email addresses, OTPs, card and bank details, Aadhaar, and PAN—before saving analyzed text or sending it for optional AI analysis. URL query strings and fragments are also redacted.
- Screenshot OCR runs in the browser. The image itself is not sent to the analysis API.
- With **Don't use AI (check on my device only)** enabled, message analysis uses the local rules engine and makes no Gemini request. Sharing content with the app still requires the browser/PWA to receive it.
- When AI is enabled and a Gemini API key is configured, redacted text (up to 4,000 characters) is sent from the server to Google Gemini. Google's data practices and free-tier terms apply; check Google's current terms before using sensitive material.
- The optional Gemini key is kept on the server in an environment variable; do not put it in a `NEXT_PUBLIC_` variable or commit it to source control.

Redaction is pattern-based and may miss sensitive details or redact text unexpectedly. Review the result and avoid submitting information you do not want processed.

## Run locally

**Requirements:** Node.js compatible with Next.js 16 and npm.

```bash
npm install
```

Copy `.env.example` to `.env.local` and, if you want AI analysis, add a Google Gemini API key:

```dotenv
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
```

`GEMINI_API_KEY` is optional. Without it, the app continues with local analysis. `GEMINI_MODEL` is optional and defaults to `gemini-3.5-flash-lite`.

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). For production, run `npm run build` followed by `npm start`. Deploy the Next.js app to a Node.js-compatible host and configure any Gemini variables in that host's server-side environment settings. PWA installation and share-target support depend on browser and platform support, and generally require HTTPS outside localhost.

## Available commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local development server |
| `npm run build` | Create a production build |
| `npm start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Run Vitest in watch mode |

## How analysis works

1. The browser extracts entities, redacts sensitive patterns, and evaluates scam signals locally.
2. The app shows the local result immediately and stores a redacted trail entry in IndexedDB.
3. If AI is enabled, the browser sends the redacted text to `/api/analyze`. The server validates the request, applies a small in-memory rate limit, and calls Gemini when configured. AI failures leave the local result available.
4. The app combines the local and optional AI assessments, then checks saved entries for trail links. Built-in playbooks provide the recommended next steps.

The local risk score is a heuristic based on known patterns. “No known scam signs” means the checker did not match its current rules; it does not prove that a message, caller, or link is legitimate.

## Project structure

```text
src/
  app/                 Next.js pages, layout, and API routes
  components/          Scam checker interface and result views
  lib/engine/           Redaction, entity extraction, rules, playbooks, and trails
  lib/ocr/              On-device screenshot text extraction
  lib/storage/          Browser IndexedDB persistence
public/
  manifest.webmanifest PWA metadata and share target
  sw.js                Service worker for shared content
tests/                 Vitest unit, API, and UI tests
```

## Limitations

- The interface and OCR are English-focused.
- Scam detection is heuristic and may miss new patterns or flag legitimate messages.
- Trail history is local to the browser and device; it does not sync between devices.
- Screenshot OCR extracts text; ScamTrail does not analyze images as evidence.
- ScamTrail does not listen to live calls, verify a sender's identity, or detect cloned voices.

## If you may have been scammed

If you have lost money or shared banking credentials, contact your bank promptly and call India's cyber fraud helpline at **1930**. You can also report at [cybercrime.gov.in](https://cybercrime.gov.in/) or report suspicious communication through [Sanchar Saathi](https://sancharsaathi.gov.in/).
