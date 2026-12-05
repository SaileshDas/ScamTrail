'use client';

import React from 'react';
import type { Level, PlaybookId, Signal } from '@/lib/types';
import styles from './ScamTrailApp.module.css';

const PLAYBOOK_STOPS: Record<Exclude<PlaybookId, 'unknown'>, [string, string, string]> = {
  courier_parcel: ['Parcel alert', 'Fake officer takes over', 'Asks for money'],
  digital_arrest: ['Accusation', 'Video call and secrecy', 'Money "for verification"'],
  kyc_bank: ['Account block warning', 'Link or app', 'Asks for OTP or PIN'],
  job_task: ['Easy task offer', 'Small payout', 'Deposit demand'],
  investment: ['Invitation', 'Fake profits', 'Withdrawal fee'],
};

function resolveCurrentStopIndex(
  playbook: Exclude<PlaybookId, 'unknown'>,
  stageId: string | null,
  signals: Signal[],
): number {
  const ids = new Set(signals.map((s) => s.id));
  switch (playbook) {
    case 'courier_parcel':
      if (stageId === 'escalation') {
        return ids.has('payment_request') ? 2 : 1;
      }
      return 0;
    case 'digital_arrest':
      if (stageId === 'isolation') {
        return ids.has('payment_request') ? 2 : 1;
      }
      return ids.has('video_call_demand') || ids.has('secrecy_isolation') ? 1 : 0;
    case 'kyc_bank':
      if (stageId === 'link') {
        return ids.has('credential_request') ? 2 : 1;
      }
      return 0;
    case 'job_task':
      if (stageId === 'bait') {
        return ids.has('upfront_fee') || ids.has('payment_request') ? 2 : 1;
      }
      return 0;
    case 'investment':
      return stageId === 'deposit' ? 2 : 0;
  }
}

interface ScamRouteProps {
  playbook: PlaybookId;
  stageId: string | null;
  level: Level;
  nextMove: string;
  signals: Signal[];
}

export default function ScamRoute({
  playbook,
  stageId,
  level,
  nextMove,
  signals,
}: ScamRouteProps) {
  if (playbook === 'unknown' || level === 'no_known_signs') {
    return (
      <section className={styles.section} aria-label="What may happen next">
        <h3 className={styles.sectionHeading}>What may happen next</h3>
        <p className={styles.bodyText}>{nextMove}</p>
      </section>
    );
  }

  const stops = PLAYBOOK_STOPS[playbook];
  const currentIdx = resolveCurrentStopIndex(playbook, stageId, signals);
  const currentDotClass =
    level === 'high' ? styles.routeDotCurrentDanger : styles.routeDotCurrentCaution;

  return (
    <section className={styles.section} aria-label="Where you are in this scam">
      <h3 className={styles.sectionHeading}>How this scam moves</h3>
      <ol className={styles.routeList}>
        {stops.map((stop, idx) => {
          const isPast = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          const isNext = idx > currentIdx;

          // Only show up to the immediate next stop after current
          if (idx > currentIdx + 1) return null;

          return (
            <li
              key={stop}
              className={`${styles.routeItem} ${isNext ? styles.routeItemNext : ''}`}
              aria-current={isCurrent ? 'step' : undefined}
            >
              <span
                aria-hidden="true"
                className={`${styles.routeDot} ${
                  isPast ? styles.routeDotPast : isCurrent ? currentDotClass : styles.routeDotNext
                }`}
              />
              <span className={styles.routeLabel}>
                {isCurrent ? (
                  <>
                    <strong>You are here:</strong> {stop}
                  </>
                ) : isNext ? (
                  <>
                    <strong>Likely next:</strong> {nextMove}
                  </>
                ) : (
                  stop
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
