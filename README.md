# ScamTrail — Fraud Shield

**Share anything suspicious to ScamTrail; it connects it with earlier approaches, says what the scammer is likely to ask next, and gives one clear action to take now.**

## Problem & Stage Targeted

Scams in India rarely happen in a single message. They move across SMS, WhatsApp, email, and phone calls—for example, a fake courier SMS escalating into a "police officer" WhatsApp call and a "digital arrest" video-call demand.

ScamTrail targets the **Approach** stage (detecting suspicious messages, call summaries, emails, links, and screenshots) and judges the **connected chain** of messages over time rather than each message in isolation.

## How It Works

1. **Local entity extraction & redaction:** Before anything is stored or sent to an AI model, phone numbers, UPI IDs, email addresses, OTPs/PINs, card numbers, Aadhaar, PAN, bank account numbers, and URL query strings/fragments are redacted on your device.
2. **Instant rules engine:** A deterministic, zero-network rules engine scores 13 scam signals (e.g., remote-access apps, `.apk` downloads, legal threats, credential requests with negation handling for "do not share OTP", authority impersonation, secrecy/isolation, suspicious links) and shows a result immediately.
3. **Optional Gemini assessment (`POST /api/analyze`):** Redacted text is sent to Gemini (`@google/genai`, default `gemini-3.5-flash-lite`) with strict untrusted-text delimiters and Zod schema validation. The AI can raise risk or refine the playbook, but can never lower the local rules score.
4. **Static playbooks:** "What they may ask next" and "Do this now" always come from static, verified playbooks—never generated freely by the AI.
5. **Scam trail linking (IndexedDB):** Links earlier items from the past 14 days that share a phone number, UPI ID, or non-official domain, or within 72 hours when both score ≥ 30 and claim the same organisation or escalate from `courier_parcel` to `digital_arrest`.
6. **PWA Share Target & On-device OCR:** Installable PWA (`manifest.webmanifest` + `sw.js`) that accepts text, links, and screenshots from Android's Share sheet. Screenshots (≤ 5 MB) are read on-device using lazy-loaded `tesseract.js` and are never uploaded.

## Privacy & AI Use

- **Zero database, zero login:** All trail history stays in your browser's IndexedDB. Use **Delete history** at any time to wipe it.
- **On-device mode:** Toggle **"Don't use AI (check on my device only)"** to run 100% locally with no network calls.
- **Gemini free tier:** When AI is enabled, only **redacted** text is sent to Google's Gemini API, whose free tier may use submitted text to improve Google products.

## Setup

```bash
npm install
cp .env.example .env.local
# Add your GEMINI_API_KEY in .env.local
npm run dev
```

Environment variables:
- `GEMINI_API_KEY` — Google Gemini API key (server-side only; optional—app works without it using the rules engine)
- `GEMINI_MODEL` — defaults to `gemini-3.5-flash-lite`

## Verification

```bash
npm test       # Vitest unit, API, and UI tests
npm run lint   # ESLint
npm run build  # Production Next.js build
```

## Limitations

- English only.
- Does not analyse live call audio or detect AI-cloned voices.
- Rules and trail matching are stored locally per device/browser; clearing browser data removes your trail.
- Desktop floating screen guard (P2) is not included in this build.
