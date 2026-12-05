'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { analyseLocal } from '@/lib/engine/analyse';
import { mergeAi } from '@/lib/engine/merge';
import { PLAYBOOKS } from '@/lib/engine/playbooks';
import { scoreToLevel } from '@/lib/engine/rules';
import {
  buildTrail,
  hashNormalizedText,
  upsertTrailEvent,
} from '@/lib/engine/trail';
import { extractTextFromImage } from '@/lib/ocr/extractText';
import { SAMPLE_CHAIN } from '@/lib/samples';
import {
  clearTrailEvents,
  consumeSharedPayload,
  deleteSampleTrailEvents,
  loadTrailEvents,
  saveTrailEvent,
} from '@/lib/storage/trailDb';
import type {
  AiAssessment,
  Analysis,
  Channel,
  Level,
  SignalId,
  TrailEvent,
  TrailResult,
} from '@/lib/types';
import styles from './ScamTrailApp.module.css';

const SIGNAL_LABELS: Record<SignalId, string> = {
  authority_impersonation: 'Claims official authority',
  legal_threat: 'Threatens arrest, warrant, or legal case',
  urgency: 'Pushes you to act immediately',
  secrecy_isolation: 'Tells you to keep it secret or stay on the call',
  payment_request: 'Asks you to transfer or pay money',
  credential_request: 'Asks for OTP, PIN, password, or card details',
  remote_access_app: 'Asks you to install a screen-sharing app',
  suspicious_link: 'Contains a suspicious or lookalike link',
  apk_download: 'Asks you to download an APK app file',
  upfront_fee: 'Asks for a fee or deposit first',
  unrealistic_return: 'Promises guaranteed or unrealistic profits',
  video_call_demand: 'Demands a video call for verification',
  account_block_threat: 'Claims your bank account, SIM, or PAN will be blocked',
};

const CHANNEL_LABELS: Record<Channel, string> = {
  paste: 'Pasted',
  share: 'Shared',
  screenshot: 'Screenshot',
  screen: 'Screen',
  sample: 'Sample',
};

const LEVEL_META: Record<Level, { title: string; icon: string; className: string }> = {
  high: { title: 'High risk', icon: '⚠️', className: styles.verdictHigh },
  caution: { title: 'Be careful', icon: '⚠️', className: styles.verdictCaution },
  no_known_signs: { title: 'No known scam signs', icon: 'ℹ️', className: styles.verdictClear },
};

function combineSharedText(title: string, text: string, url: string): string {
  const parts: string[] = [];
  if (title.trim()) parts.push(title.trim());
  if (text.trim()) parts.push(text.trim());
  if (url.trim() && !text.includes(url.trim())) {
    parts.push(url.trim());
  }
  return parts.join('\n');
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function ScamTrailApp() {
  const [inputText, setInputText] = useState('');
  const [dontUseAi, setDontUseAi] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isInputCollapsed, setIsInputCollapsed] = useState(false);
  const [confirmDeleteHistory, setConfirmDeleteHistory] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [history, setHistory] = useState<TrailEvent[]>([]);
  const [result, setResult] = useState<{
    event: TrailEvent;
    trail: TrailResult;
    aiNote: string | null;
  } | null>(null);

  const aiCacheRef = useRef<Map<string, AiAssessment | null>>(new Map());
  const mountedRef = useRef(true);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const focusResult = useCallback(() => {
    requestAnimationFrame(() => {
      const el = resultRef.current;
      if (!el) return;
      el.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      el.focus?.({ preventScroll: true });
    });
  }, []);

  const runCheck = useCallback(
    async (rawText: string, channel: Channel, currentHistory?: TrailEvent[]) => {
      const trimmed = rawText.trim();
      if (!trimmed) {
        setStatusNote('Please paste a message, link, or upload a screenshot first.');
        return;
      }

      setStatusNote(null);
      setShareStatus(null);
      setConfirmDeleteHistory(false);
      setIsChecking(true);

      const baseHistory = currentHistory ?? (await loadTrailEvents());
      const local = analyseLocal(trimmed);
      const textHash = hashNormalizedText(local.redactedText);
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `evt-${Date.now()}`;
      const createdAt = Date.now();

      const candidateEvent: TrailEvent = {
        id,
        createdAt,
        channel,
        redactedText: local.redactedText,
        textHash,
        entities: local.entities,
        analysis: local.analysis,
      };

      const firstUpsert = upsertTrailEvent(baseHistory, candidateEvent);
      const initialEvent = firstUpsert.event;
      const initialTrail = buildTrail(initialEvent, baseHistory);

      if (mountedRef.current) {
        setIsInputCollapsed(true);
        setHistory(firstUpsert.history);
        setResult({
          event: initialEvent,
          trail: initialTrail,
          aiNote: dontUseAi ? 'Checked on your device. AI check is turned off.' : 'Checking with AI...',
        });
        focusResult();
      }

      await saveTrailEvent(initialEvent);

      let finalAnalysis: Analysis = local.analysis;
      let aiNote: string | null = dontUseAi ? 'Checked on your device. AI check is turned off.' : null;
      const hasLink = local.entities.domains.length > 0;

      if (!dontUseAi) {
        const cacheKey = textHash;
        if (aiCacheRef.current.has(cacheKey)) {
          const cached = aiCacheRef.current.get(cacheKey) ?? null;
          finalAnalysis = mergeAi(local.analysis, cached, [trimmed, local.redactedText], hasLink);
          aiNote = cached ? null : 'Checked on your device (AI unavailable right now).';
        } else {
          try {
            const res = await fetch('/api/analyze', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: local.redactedText.slice(0, 4000),
                channel,
              }),
            });
            if (res.ok) {
              const data = (await res.json()) as { ai: AiAssessment | null; reason?: string };
              aiCacheRef.current.set(cacheKey, data.ai);
              finalAnalysis = mergeAi(
                local.analysis,
                data.ai,
                [trimmed, local.redactedText],
                hasLink,
              );
              if (!data.ai) {
                aiNote = 'Checked on your device (AI unavailable right now).';
              }
            } else {
              aiNote = 'Checked on your device (AI unavailable right now).';
            }
          } catch {
            aiNote = 'Checked on your device (AI unavailable right now).';
          }
        }
      }

      const finalCandidate: TrailEvent = {
        ...initialEvent,
        analysis: finalAnalysis,
      };
      const finalUpsert = upsertTrailEvent(firstUpsert.history, finalCandidate);
      const finalEvent = finalUpsert.event;
      const finalTrail = buildTrail(finalEvent, finalUpsert.history);

      await saveTrailEvent(finalEvent);

      if (mountedRef.current) {
        setHistory(finalUpsert.history);
        setResult({
          event: finalEvent,
          trail: finalTrail,
          aiNote,
        });
        setIsChecking(false);
      }
    },
    [dontUseAi, focusResult],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Service worker registration optional in unsupported contexts
      });
    }

    let cancelled = false;
    (async () => {
      const loaded = await loadTrailEvents();
      if (!cancelled) {
        setHistory(loaded);
      }

      const params = new URLSearchParams(window.location.search);
      if (params.get('share_fallback') === '1') {
        if (!cancelled) {
          setStatusNote('Please paste the message below to check it.');
        }
        return;
      }

      if (params.get('shared') === '1') {
        const payload = await consumeSharedPayload();
        if (!payload || cancelled) return;

        let textToCheck = combineSharedText(payload.title, payload.text, payload.url);
        if (!textToCheck && payload.imageBuffer) {
          try {
            setOcrStatus('Reading text from shared screenshot on your device...');
            const blob = new Blob([payload.imageBuffer], {
              type: payload.imageType || 'image/png',
            });
            textToCheck = await extractTextFromImage(blob);
          } catch (err) {
            if (!cancelled) {
              setStatusNote(err instanceof Error ? err.message : 'Could not read screenshot.');
            }
          } finally {
            if (!cancelled) setOcrStatus(null);
          }
        }

        if (textToCheck && !cancelled) {
          setInputText(textToCheck);
          await runCheck(textToCheck, 'share', loaded);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [runCheck]);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runCheck(inputText, 'paste');
  };

  const handleExpandInput = () => {
    setIsInputCollapsed(false);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleScreenshotChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusNote(null);
    setOcrStatus('Reading screenshot on your device...');
    try {
      const extracted = await extractTextFromImage(file);
      if (!extracted) {
        setStatusNote('No readable text found in that screenshot. Try pasting the text instead.');
        return;
      }
      setInputText(extracted);
      await runCheck(extracted, 'screenshot');
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Could not read screenshot.');
    } finally {
      setOcrStatus(null);
      e.target.value = '';
    }
  };

  const handleLoadSample = async () => {
    setStatusNote(null);
    await deleteSampleTrailEvents();
    let current = await loadTrailEvents();
    const now = Date.now();

    for (let i = 0; i < SAMPLE_CHAIN.length - 1; i++) {
      const item = SAMPLE_CHAIN[i];
      const local = analyseLocal(item.text);
      const evt: TrailEvent = {
        id: `${item.id}-${now}`,
        createdAt: now + item.offsetMs,
        channel: 'sample',
        redactedText: local.redactedText,
        textHash: hashNormalizedText(local.redactedText),
        entities: local.entities,
        analysis: local.analysis,
      };
      const upserted = upsertTrailEvent(current, evt);
      current = upserted.history;
      await saveTrailEvent(upserted.event);
    }

    const lastSample = SAMPLE_CHAIN[SAMPLE_CHAIN.length - 1];
    setInputText(lastSample.text);
    setHistory(current);
    await runCheck(lastSample.text, 'sample', current);
  };

  const handleRemoveSamples = async () => {
    await deleteSampleTrailEvents();
    const remaining = await loadTrailEvents();
    setHistory(remaining);
    if (result?.event.channel === 'sample') {
      setResult(null);
      setIsInputCollapsed(false);
      setInputText('');
    }
    setStatusNote('Sample messages removed.');
  };

  const handleDeleteHistory = async () => {
    await clearTrailEvents();
    aiCacheRef.current.clear();
    setHistory([]);
    setResult(null);
    setIsInputCollapsed(false);
    setConfirmDeleteHistory(false);
    setStatusNote('All local history deleted from this device.');
  };

  const handleShareWithFamily = async () => {
    if (!result) return;
    const effectiveLevel =
      result.trail.score > result.event.analysis.score
        ? scoreToLevel(result.trail.score)
        : result.event.analysis.level;
    const summary = [
      `ScamTrail Alert: ${LEVEL_META[effectiveLevel].title}`,
      `Action: ${result.event.analysis.action}`,
      `Likely next move: ${result.event.analysis.nextMove}`,
      `Message snippet: ${result.event.redactedText.slice(0, 160)}`,
    ].join('\n');

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'ScamTrail Warning',
          text: summary,
        });
        setShareStatus('Shared warning.');
        return;
      } catch {
        // User cancelled or share failed; fall back to clipboard
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(summary);
        setShareStatus('Warning copied. Paste it in WhatsApp or SMS to warn family.');
        return;
      } catch {
        // Ignore
      }
    }
    setShareStatus('Could not open share sheet. Please call a family member directly.');
  };

  const hasSamples = history.some((h) => h.channel === 'sample');

  const effectiveScore = result
    ? Math.max(result.event.analysis.score, result.trail.score)
    : 0;
  const effectiveLevel: Level = result ? scoreToLevel(effectiveScore) : 'no_known_signs';
  const levelInfo = LEVEL_META[effectiveLevel];
  const needsUrgent1930 =
    result &&
    effectiveLevel === 'high' &&
    result.event.analysis.signals.some(
      (s) => s.id === 'payment_request' || s.id === 'upfront_fee',
    );

  return (
    <main className={styles.container}>
      <header className={styles.header}>
        <div className={styles.brandRow}>
          <h1 className={styles.title}>ScamTrail</h1>
        </div>
        <p className={styles.subtitle}>
          Check suspicious messages, links, or screenshots. Connects linked approaches and tells you
          what to do next.
        </p>
      </header>

      <section className={styles.card} aria-label="Check a suspicious message">
        {isInputCollapsed ? (
          <div className={styles.buttonRow}>
            <button type="button" className={styles.secondaryBtn} onClick={handleExpandInput}>
              Check another
            </button>
          </div>
        ) : (
          <form onSubmit={handleFormSubmit}>
            <label htmlFor="scam-input" className={styles.label}>
              Paste a suspicious message, call summary, or link
            </label>
            <textarea
              ref={inputRef}
              id="scam-input"
              className={styles.textarea}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Example: FedEx parcel held at customs... or paste an SMS, WhatsApp text, or link"
            />

            <div className={styles.buttonRow}>
              <button type="submit" className={styles.primaryBtn} disabled={isChecking}>
                {isChecking ? 'Checking...' : 'Check this'}
              </button>

              <label className={`${styles.secondaryBtn} ${styles.fileLabel}`}>
                <span>Upload screenshot</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleScreenshotChange}
                  className={styles.fileInput}
                  aria-label="Upload screenshot image"
                />
              </label>

              <button type="button" className={styles.secondaryBtn} onClick={handleLoadSample}>
                See an example
              </button>
            </div>

            <div className={styles.toggleRow}>
              <input
                id="no-ai-toggle"
                type="checkbox"
                className={styles.checkbox}
                checked={dontUseAi}
                onChange={(e) => setDontUseAi(e.target.checked)}
              />
              <label htmlFor="no-ai-toggle">Don&apos;t use AI (check on my device only)</label>
            </div>

            <p className={styles.privacyNote}>
              Privacy: Phone numbers, OTPs, bank accounts, Aadhaar, PAN, and UPI IDs are removed on
              your device first. Only redacted text is sent to Google&apos;s Gemini, whose free tier
              may use it to improve products.
            </p>
          </form>
        )}

        {ocrStatus && (
          <p className={styles.notice} role="status">
            {ocrStatus}
          </p>
        )}
        {statusNote && (
          <p className={styles.notice} role="status">
            {statusNote}
          </p>
        )}
      </section>

      <section aria-live="polite" aria-label="Analysis result">
        {result && (
          <>
            {/* 1. Level in words, icon and colour */}
            <div
              ref={resultRef}
              tabIndex={-1}
              className={`${styles.verdict} ${levelInfo.className}`}
            >
              <div className={styles.verdictHeader}>
                <span aria-hidden="true">{levelInfo.icon}</span>
                <h2 className={styles.verdictTitle}>{levelInfo.title}</h2>
              </div>
              <p className={styles.verdictMeta}>
                Pattern: {PLAYBOOKS[result.event.analysis.playbook].label}
                {result.trail.linked.length > 0
                  ? ` · Linked with ${result.trail.linked.length} earlier ${
                      result.trail.linked.length === 1 ? 'message' : 'messages'
                    }`
                  : ''}
              </p>
              {result.event.analysis.explanation && (
                <p className={styles.verdictExplanation}>{result.event.analysis.explanation}</p>
              )}
              {result.aiNote && <p className={styles.verdictMeta}>{result.aiNote}</p>}
            </div>

            {/* 2. Do this now: one sentence, one primary button */}
            <div className={styles.card}>
              <h3 className={styles.sectionHeading}>Do this now</h3>
              <p className={styles.actionText}>{result.event.analysis.action}</p>
              {needsUrgent1930 ? (
                <a href="tel:1930" className={styles.dangerBtn}>
                  Call 1930 now
                </a>
              ) : (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={handleShareWithFamily}
                >
                  Tell a family member
                </button>
              )}
              <p className={styles.telLine}>
                Already paid or shared an OTP? <a href="tel:1930">Call 1930 now</a>.
              </p>
              {shareStatus && (
                <p className={styles.notice} role="status">
                  {shareStatus}
                </p>
              )}
            </div>

            {/* 3. What they may ask next */}
            <div className={styles.card}>
              <h3 className={styles.sectionHeading}>What they may ask next</h3>
              <p className={styles.trailSnippet}>{result.event.analysis.nextMove}</p>
            </div>

            {/* 4. Why: up to 4 detected signals with the matched phrase */}
            <div className={styles.card}>
              <h3 className={styles.sectionHeading}>Why</h3>
              {result.event.analysis.signals.length > 0 ? (
                <ul className={styles.signalList}>
                  {result.event.analysis.signals.slice(0, 4).map((sig) => (
                    <li key={sig.id}>
                      {SIGNAL_LABELS[sig.id]}{' '}
                      <span className={styles.evidence}>&ldquo;{sig.evidence}&rdquo;</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.trailSnippet}>
                  No common scam phrases were detected in this text.
                </p>
              )}
            </div>

            {/* 5. Trail: linked earlier items as a timeline */}
            <div className={styles.card}>
              <div className={styles.brandRow}>
                <h3 className={styles.sectionHeading}>Trail</h3>
                {hasSamples && (
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={handleRemoveSamples}
                  >
                    Remove samples
                  </button>
                )}
              </div>
              {result.trail.linked.length > 0 ? (
                <ol className={styles.trailList}>
                  {result.trail.linked.map((item) => (
                    <li key={item.id} className={styles.trailItem}>
                      <div className={styles.trailMeta}>
                        <span>{formatTime(item.createdAt)}</span>
                        <span className={styles.badge}>{CHANNEL_LABELS[item.channel]}</span>
                        <span className={styles.badge}>{LEVEL_META[item.analysis.level].title}</span>
                      </div>
                      <p className={styles.trailSnippet}>{item.redactedText.slice(0, 140)}</p>
                    </li>
                  ))}
                  <li className={styles.trailItem}>
                    <div className={styles.trailMeta}>
                      <span>Now</span>
                      <span className={styles.badge}>{CHANNEL_LABELS[result.event.channel]}</span>
                      <span className={styles.badge}>{levelInfo.title}</span>
                    </div>
                    <p className={styles.trailSnippet}>
                      {result.event.redactedText.slice(0, 140)}
                    </p>
                  </li>
                </ol>
              ) : (
                <p className={styles.trailSnippet}>
                  No earlier messages on this device match this sender, link, or story yet.
                </p>
              )}

              <div className={styles.trailFooter}>
                {confirmDeleteHistory ? (
                  <>
                    <span>Delete all saved history on this device?</span>
                    <button
                      type="button"
                      className={styles.dangerBtn}
                      onClick={handleDeleteHistory}
                    >
                      Confirm delete
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => setConfirmDeleteHistory(false)}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={styles.dangerBtn}
                    onClick={() => setConfirmDeleteHistory(true)}
                  >
                    Delete history
                  </button>
                )}
              </div>
            </div>

            {/* 6. Secondary actions */}
            <div className={styles.card}>
              <h3 className={styles.sectionHeading}>Other actions</h3>
              <div className={styles.buttonRow}>
                <a href="tel:1930" className={styles.linkBtn}>
                  Call 1930
                </a>
                <a
                  href="https://cybercrime.gov.in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.linkBtn}
                >
                  cybercrime.gov.in
                </a>
                <a
                  href="https://sancharsaathi.gov.in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.linkBtn}
                >
                  sancharsaathi.gov.in
                </a>
              </div>
            </div>
          </>
        )}
      </section>

      <footer className={styles.footerNote}>
        <p>
          <strong>Add to home screen:</strong> On Android Chrome, open the browser menu (⋮) and tap{' '}
          <em>Add to home screen</em> or <em>Install app</em>. Then you can share directly from
          WhatsApp or SMS to ScamTrail.
        </p>
      </footer>
    </main>
  );
}
