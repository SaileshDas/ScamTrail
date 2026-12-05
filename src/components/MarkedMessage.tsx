'use client';

import React, { useState } from 'react';
import type { Level, Signal, SignalId } from '@/lib/types';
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

const PLACEHOLDER_LABELS: Record<string, string> = {
  '[PHONE]': 'phone number hidden',
  '[UPI]': 'UPI ID hidden',
  '[EMAIL]': 'email hidden',
  '[OTP]': 'OTP hidden',
  '[CARD]': 'card hidden',
  '[AADHAAR]': 'Aadhaar hidden',
  '[PAN]': 'PAN hidden',
  '[ACCOUNT]': 'account hidden',
};

const PLACEHOLDER_REGEX = /\[(PHONE|UPI|EMAIL|OTP|CARD|AADHAAR|PAN|ACCOUNT)\]/g;

interface MatchSpan {
  start: number;
  end: number;
  num: number;
}

function findNonOverlappingSpans(text: string, signals: Signal[]): MatchSpan[] {
  const lower = text.toLowerCase();
  const spans: MatchSpan[] = [];

  signals.forEach((sig, index) => {
    const needle = sig.evidence.trim().toLowerCase();
    if (!needle) return;
    let searchFrom = 0;
    while (searchFrom < lower.length) {
      const idx = lower.indexOf(needle, searchFrom);
      if (idx === -1) break;
      const end = idx + needle.length;
      const overlaps = spans.some((s) => idx < s.end && end > s.start);
      if (!overlaps) {
        spans.push({ start: idx, end, num: index + 1 });
        break;
      }
      searchFrom = idx + 1;
    }
  });

  return spans.sort((a, b) => a.start - b.start);
}

function renderWithPlaceholders(segment: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  for (const match of segment.matchAll(PLACEHOLDER_REGEX)) {
    const idx = match.index ?? 0;
    if (idx > lastIdx) {
      nodes.push(segment.slice(lastIdx, idx));
    }
    const token = match[0];
    nodes.push(
      <span key={`${keyPrefix}-chip-${idx}`} className={styles.redactedChip}>
        {PLACEHOLDER_LABELS[token] ?? 'detail hidden'}
      </span>,
    );
    lastIdx = idx + token.length;
  }
  if (lastIdx < segment.length) {
    nodes.push(segment.slice(lastIdx));
  }
  return nodes;
}

interface MarkedMessageProps {
  redactedText: string;
  signals: Signal[];
  level: Level;
}

export default function MarkedMessage({ redactedText, signals, level }: MarkedMessageProps) {
  const [expanded, setExpanded] = useState(false);
  const topSignals = signals.slice(0, 4);
  const spans = findNonOverlappingSpans(redactedText, topSignals);

  const lineCount = redactedText.split('\n').length;
  const needsCollapse = lineCount > 8 || redactedText.length > 480;

  const markClass =
    level === 'high'
      ? styles.markDanger
      : level === 'caution'
        ? styles.markCaution
        : styles.markNeutral;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  spans.forEach((span, idx) => {
    if (span.start > cursor) {
      nodes.push(...renderWithPlaceholders(redactedText.slice(cursor, span.start), `pre-${idx}`));
    }
    nodes.push(
      <mark key={`mark-${span.start}`} className={`${styles.mark} ${markClass}`}>
        {renderWithPlaceholders(redactedText.slice(span.start, span.end), `in-${idx}`)}
        <sup className={styles.markSup}>{span.num}</sup>
      </mark>,
    );
    cursor = span.end;
  });
  if (cursor < redactedText.length) {
    nodes.push(...renderWithPlaceholders(redactedText.slice(cursor), 'tail'));
  }

  return (
    <section className={styles.section} aria-label="What gave it away">
      <h3 className={styles.sectionHeading}>What gave it away</h3>
      <blockquote
        className={`${styles.messageQuote} ${
          needsCollapse && !expanded ? styles.messageCollapsed : ''
        }`}
      >
        {nodes}
      </blockquote>
      {needsCollapse && (
        <button
          type="button"
          className={styles.tertiaryBtn}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? 'Show less' : 'Show full message'}
        </button>
      )}

      {topSignals.length > 0 ? (
        <ol className={styles.reasonList}>
          {topSignals.map((sig, idx) => (
            <li key={sig.id} className={styles.reasonItem}>
              <span className={styles.reasonNum} aria-hidden="true">
                {idx + 1}
              </span>
              <span>{SIGNAL_LABELS[sig.id]}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.bodyText}>No common scam phrases were detected in this message.</p>
      )}
    </section>
  );
}
