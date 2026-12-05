import { describe, expect, it } from 'vitest';
import { analyseLocal } from '@/lib/engine/analyse';
import { buildTrail, upsertTrailEvent } from '@/lib/engine/trail';
import type { TrailEvent } from '@/lib/types';

function makeEvent(id: string, createdAt: number, text: string): TrailEvent {
  const local = analyseLocal(text);
  return {
    id,
    createdAt,
    channel: 'paste',
    redactedText: local.redactedText,
    entities: local.entities,
    analysis: local.analysis,
  };
}

describe('buildTrail', () => {
  const now = Date.UTC(2026, 11, 5, 12, 0, 0);
  const DAY = 24 * 60 * 60 * 1000;

  it('links items sharing a phone number and boosts trail score', () => {
    const earlier = makeEvent(
      'e1',
      now - 2 * DAY,
      'FedEx parcel held at customs. Call +91 98765 00001 immediately.',
    );
    const current = makeEvent(
      'e2',
      now,
      'This is Inspector Verma from Mumbai Police. Arrest warrant issued. Call +91 98765 00001.',
    );

    const trail = buildTrail(current, [earlier]);
    expect(trail.linked).toHaveLength(1);
    expect(trail.linked[0].id).toBe('e1');
    expect(trail.score).toBeGreaterThanOrEqual(current.analysis.score);
  });

  it('does not link items older than 14 days', () => {
    const old = makeEvent('e-old', now - 15 * DAY, 'Call +91 98765 00001 for parcel.');
    const current = makeEvent('e-now', now, 'Call +91 98765 00001 for arrest warrant.');

    const trail = buildTrail(current, [old]);
    expect(trail.linked).toHaveLength(0);
  });

  it('does not link on official domains', () => {
    const earlier = makeEvent('e1', now - DAY, 'Track your order at https://amazon.in/orders');
    const current = makeEvent('e2', now, 'Check your refund at https://amazon.in/refund');

    const trail = buildTrail(current, [earlier]);
    expect(trail.linked).toHaveLength(0);
  });

  it('links courier_parcel to digital_arrest within 72 hours when both score >= 30', () => {
    const courier = makeEvent(
      'e1',
      now - DAY,
      'FedEx Alert: Illegal items found in your parcel at Customs. Urgent action required at https://fedex-customs.example/clear',
    );
    const police = makeEvent(
      'e2',
      now,
      'Mumbai Police Cyber Crime Branch: Case registered for money laundering. Join a WhatsApp video call immediately.',
    );

    expect(courier.analysis.playbook).toBe('courier_parcel');
    expect(courier.analysis.score).toBeGreaterThanOrEqual(30);
    expect(police.analysis.playbook).toBe('digital_arrest');

    const trail = buildTrail(police, [courier]);
    expect(trail.linked).toHaveLength(1);
    expect(trail.linked[0].id).toBe('e1');
  });

  it('updates existing trail item on duplicate normalised redacted text and never links to itself', () => {
    const first = makeEvent('e1', now - 1000, '  FedEx   parcel held. Call +91 98765 00001  ');
    const duplicateWithAi = {
      ...makeEvent('e2', now, 'fedex parcel held. call +91 98765 00001'),
      analysis: {
        ...first.analysis,
        score: 75,
        level: 'high' as const,
        aiUsed: true,
        explanation: 'AI confirmed courier scam.',
      },
    };

    const upserted = upsertTrailEvent([first], duplicateWithAi);
    expect(upserted.history).toHaveLength(1);
    expect(upserted.history[0].id).toBe('e1');
    expect(upserted.history[0].analysis.aiUsed).toBe(true);
    expect(upserted.history[0].analysis.score).toBe(75);

    const trail = buildTrail(duplicateWithAi, [first]);
    expect(trail.linked).toHaveLength(0);
  });
});
