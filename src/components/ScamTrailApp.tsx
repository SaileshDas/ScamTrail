'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { analyseLocal } from '@/lib/engine/analyse';
import { mergeAi } from '@/lib/engine/merge';
import { PLAYBOOKS } from '@/lib/engine/playbooks';
import { isOfficialDomain, scoreToLevel } from '@/lib/engine/rules';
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
  TrailEvent,
  TrailResult,
} from '@/lib/types';
import MarkedMessage from './MarkedMessage';
import ScamRoute from './ScamRoute';
import styles from './ScamTrailApp.module.css';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const CHANNEL_LABELS: Record<Channel, string> = {
  paste: 'Pasted',
  share: 'Shared',
  screenshot: 'Screenshot',
  screen: 'Screen',
  sample: 'Sample',
};

const LEVEL_META: Record<Level, { title: string; bandClass: string }> = {
  high: { title: 'High risk', bandClass: styles.verdictDanger },
  caution: { title: 'Be careful', bandClass: styles.verdictCaution },
  no_known_signs: { title: 'No known scam signs', bandClass: styles.verdictNeutral },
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

function describeLinkReason(current: TrailEvent, earlier: TrailEvent): string {
  if (current.entities.phones.some((p) => earlier.entities.phones.includes(p))) {
    return 'Linked by same phone number';
  }
  if (current.entities.upiIds.some((u) => earlier.entities.upiIds.includes(u))) {
    return 'Linked by same UPI ID';
  }
  const nonOfficial = current.entities.domains.filter((d) => !isOfficialDomain(d));
  if (nonOfficial.some((d) => earlier.entities.domains.includes(d))) {
    return 'Linked by same web link';
  }
  if (
    current.entities.claimedOrg &&
    earlier.entities.claimedOrg &&
    current.entities.claimedOrg === earlier.entities.claimedOrg
  ) {
    return `Both claim to be ${current.entities.claimedOrg}`;
  }
  return 'Courier alert escalating to fake police';
}

function BrandMark() {
  return (
    <svg width="28" height="14" viewBox="0 0 28 14" fill="none" aria-hidden="true">
      <line x1="4" y1="7" x2="24" y2="7" stroke="#c9d1dc" strokeWidth="2.5" />
      <circle cx="4" cy="7" r="3.5" fill="#ffffff" />
      <circle cx="14" cy="7" r="3.5" fill="#ffffff" />
      <circle cx="24" cy="7" r="3.5" fill="#b3261e" />
    </svg>
  );
}

function VerdictIcon({ level }: { level: Level }) {
  if (level === 'no_known_signs') {
    return (
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2.2" />
        <line x1="12" y1="10" x2="12" y2="16" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="12" cy="7" r="1.2" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3L22 20H2L12 3Z"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <line x1="12" y1="9" x2="12" y2="14" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="12" cy="17" r="1.2" fill="currentColor" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9 6L15 12L9 18"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function ScamTrailApp() {
  const [inputText, setInputText] = useState('');
  const [dontUseAi, setDontUseAi] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isCheckingAi, setIsCheckingAi] = useState(false);
  const [isInputCollapsed, setIsInputCollapsed] = useState(false);
  const [confirmDeleteHistory, setConfirmDeleteHistory] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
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
  const verdictRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const focusVerdict = useCallback(() => {
    requestAnimationFrame(() => {
      const el = verdictRef.current;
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
        setIsCheckingAi(!dontUseAi);
        setResult({
          event: initialEvent,
          trail: initialTrail,
          aiNote: dontUseAi ? 'Checked on your device. AI check is turned off.' : null,
        });
        focusVerdict();
      }

      await saveTrailEvent(initialEvent);

      let finalAnalysis: Analysis = local.analysis;
      let aiNote: string | null = dontUseAi
        ? 'Checked on your device. AI check is turned off.'
        : null;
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
        setIsCheckingAi(false);
        setIsChecking(false);
      }
    },
    [dontUseAi, focusVerdict],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Service worker registration optional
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

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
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
        // User cancelled or share failed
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
  const effectiveScore = result ? Math.max(result.event.analysis.score, result.trail.score) : 0;
  const effectiveLevel: Level = result ? scoreToLevel(effectiveScore) : 'no_known_signs';
  const levelInfo = LEVEL_META[effectiveLevel];
  const needsUrgent1930 =
    result &&
    effectiveLevel === 'high' &&
    result.event.analysis.signals.some(
      (s) => s.id === 'payment_request' || s.id === 'upfront_fee',
    );
  const showMobileBar = Boolean(result && effectiveLevel === 'high');

  return (
    <div className={`${styles.page} ${showMobileBar ? styles.pageWithMobileBar : ''}`}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.wordmark}>
            <BrandMark />
            <span>ScamTrail</span>
          </Link>
          <a href="tel:1930" className={styles.headerCall}>
            Call 1930
          </a>
        </div>
      </header>

      <main>
        {isInputCollapsed ? (
          <div className={styles.collapsedBar}>
            <div className={styles.inner}>
              <button type="button" className={styles.secondaryBtn} onClick={handleExpandInput}>
                Check another message
              </button>
            </div>
          </div>
        ) : (
          <>
            <section className={styles.inkBand} aria-label="Check a suspicious message">
              <div className={styles.inner}>
                <h1 className={styles.homeHeadline}>Got a message that worries you?</h1>
                <p className={styles.homeSub}>Check it before you pay, click or reply.</p>

                <form onSubmit={handleFormSubmit}>
                  <label htmlFor="scam-input" className={styles.srLabel}>
                    Paste the message or link here
                  </label>
                  <textarea
                    ref={inputRef}
                    id="scam-input"
                    className={styles.textarea}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Paste the message or link here"
                  />

                  <button type="submit" className={styles.primaryBtn} disabled={isChecking}>
                    {isChecking ? 'Checking...' : 'Check this message'}
                  </button>

                  <div className={styles.tertiaryRow}>
                    <label className={`${styles.tertiaryBtnInk} ${styles.fileLabel}`}>
                      <span>Upload a screenshot</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleScreenshotChange}
                        className={styles.fileInput}
                        aria-label="Upload screenshot image"
                      />
                    </label>

                    <button
                      type="button"
                      className={styles.tertiaryBtnInk}
                      onClick={handleLoadSample}
                    >
                      See an example
                    </button>
                  </div>
                </form>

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
              </div>
            </section>

            <section className={styles.groundBand} aria-label="WhatsApp sharing and privacy">
              <div className={styles.inner}>
                <h2 className={styles.sectionHeading}>Check straight from WhatsApp</h2>
                <ol className={styles.stepsList}>
                  <li>Install ScamTrail</li>
                  <li>Press Share on a message</li>
                  <li>Pick ScamTrail</li>
                </ol>

                {installPrompt && (
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={handleInstallClick}
                  >
                    Install app
                  </button>
                )}

                <div className={styles.switchRow}>
                  <label htmlFor="no-ai-switch">
                    Don&apos;t use AI (check on my device only)
                  </label>
                  <button
                    id="no-ai-switch"
                    type="button"
                    role="switch"
                    aria-checked={dontUseAi}
                    className={styles.switchBtn}
                    onClick={() => setDontUseAi((prev) => !prev)}
                  >
                    <span className={styles.switchThumb} />
                  </button>
                </div>

                <p className={styles.privacyNote}>
                  Phone numbers, OTPs, bank accounts, Aadhaar, PAN and UPI IDs are removed on your
                  device first. Only redacted text is sent to Google&apos;s Gemini, whose free tier
                  may use it to improve products.
                </p>
              </div>
            </section>
          </>
        )}

        <div aria-live="polite" aria-label="Analysis result">
          {result && (
            <>
              <section
                ref={verdictRef}
                tabIndex={-1}
                className={`${styles.verdictBand} ${levelInfo.bandClass}`}
              >
                <div className={styles.inner}>
                  <div className={styles.verdictTop}>
                    <VerdictIcon level={effectiveLevel} />
                    <h2 className={styles.verdictTitle}>{levelInfo.title}</h2>
                  </div>

                  <p className={styles.verdictSub}>
                    {result.event.analysis.explanation ||
                      `Looks like a ${PLAYBOOKS[result.event.analysis.playbook].label.toLowerCase()}.`}
                  </p>

                  {isCheckingAi && (
                    <p className={styles.loadingLine} role="status">
                      Checking further...
                    </p>
                  )}
                  {!isCheckingAi && result.aiNote && (
                    <p className={styles.loadingLine}>{result.aiNote}</p>
                  )}

                  <div className={styles.actionBlock}>
                    <h3 className={styles.actionLabel}>Do this now</h3>
                    <p className={styles.actionSentence}>{result.event.analysis.action}</p>

                    <div className={showMobileBar ? styles.hideOnMobile : undefined}>
                      {needsUrgent1930 ? (
                        <a href="tel:1930" className={styles.primaryBtn}>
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
                    </div>

                    <p className={styles.telLine}>
                      Already paid or shared an OTP? <a href="tel:1930">Call 1930</a>
                    </p>
                    {shareStatus && (
                      <p className={styles.notice} role="status">
                        {shareStatus}
                      </p>
                    )}
                  </div>
                </div>
              </section>

              <div className={styles.resultBody}>
                <div className={styles.inner}>
                  <ScamRoute
                    playbook={result.event.analysis.playbook}
                    stageId={result.event.analysis.stageId}
                    level={effectiveLevel}
                    nextMove={result.event.analysis.nextMove}
                    signals={result.event.analysis.signals}
                  />

                  <MarkedMessage
                    redactedText={result.event.redactedText}
                    signals={result.event.analysis.signals}
                    level={effectiveLevel}
                  />

                  {result.trail.linked.length > 0 && (
                    <section className={styles.section} aria-label="Earlier messages">
                      <h3 className={styles.sectionHeading}>Earlier messages</h3>
                      <ol className={styles.routeList}>
                        {result.trail.linked.map((item) => (
                          <li key={item.id} className={styles.routeItem}>
                            <span
                              aria-hidden="true"
                              className={`${styles.routeDot} ${styles.routeDotPast}`}
                            />
                            <div>
                              <div className={styles.trailMeta}>
                                {formatTime(item.createdAt)} · {CHANNEL_LABELS[item.channel]} ·{' '}
                                {PLAYBOOKS[item.analysis.playbook].label}
                              </div>
                              <p className={styles.bodyText}>{item.redactedText.slice(0, 120)}</p>
                              <p className={styles.trailReason}>
                                {describeLinkReason(result.event, item)}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ol>

                      {hasSamples && (
                        <button
                          type="button"
                          className={styles.tertiaryBtn}
                          onClick={handleRemoveSamples}
                        >
                          Remove sample messages
                        </button>
                      )}
                    </section>
                  )}

                  <section className={styles.section} aria-label="Report this scam">
                    <h3 className={styles.sectionHeading}>Report it</h3>
                    <ul className={styles.reportList}>
                      <li className={styles.reportRow}>
                        <a href="tel:1930" className={styles.reportLink}>
                          <span>Call 1930 (National Cyber Helpline)</span>
                          <ChevronIcon />
                        </a>
                      </li>
                      <li className={styles.reportRow}>
                        <a
                          href="https://cybercrime.gov.in"
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.reportLink}
                        >
                          <span>Report on cybercrime.gov.in</span>
                          <ChevronIcon />
                        </a>
                      </li>
                      <li className={styles.reportRow}>
                        <a
                          href="https://sancharsaathi.gov.in"
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.reportLink}
                        >
                          <span>Report on sancharsaathi.gov.in</span>
                          <ChevronIcon />
                        </a>
                      </li>
                    </ul>
                  </section>

                  <section className={styles.section} aria-label="History controls">
                    {confirmDeleteHistory ? (
                      <div className={styles.confirmRow}>
                        <span>Delete all saved history on this device?</span>
                        <button
                          type="button"
                          className={styles.dangerOutlineBtn}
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
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={styles.tertiaryBtn}
                        onClick={() => setConfirmDeleteHistory(true)}
                      >
                        Delete my history
                      </button>
                    )}
                  </section>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {showMobileBar && (
        <div className={styles.mobileBar} role="region" aria-label="Quick safety actions">
          <a href="tel:1930" className={styles.mobileDangerBtn}>
            Call 1930
          </a>
          <button
            type="button"
            className={styles.mobileOutlineBtn}
            onClick={handleShareWithFamily}
          >
            Tell family
          </button>
        </div>
      )}
    </div>
  );
}
