import type { Level, PlaybookId, SignalId } from '../types';

export interface PlaybookStage {
  id: string;
  nextMove: string;
}

export interface PlaybookDef {
  id: PlaybookId;
  label: string;
  stages: PlaybookStage[];
  defaultNextMove: string;
  actions: Record<Level, string>;
  actionsNoLink?: Partial<Record<Level, string>>;
}

export const PLAYBOOKS: Record<PlaybookId, PlaybookDef> = {
  courier_parcel: {
    id: 'courier_parcel',
    label: 'Courier / Parcel Scam',
    stages: [
      {
        id: 'parcel_alert',
        nextMove: 'A caller may claim illegal items are in your name.',
      },
      {
        id: 'escalation',
        nextMove: 'They may transfer you to a fake police officer.',
      },
    ],
    defaultNextMove: 'A caller may claim illegal items are in your name.',
    actions: {
      high: 'Do not pay or stay on the call. Hang up and call a family member.',
      caution:
        'Do not call back the number in this message. Check directly on the official courier site.',
      no_known_signs:
        'If you are unsure, check the tracking number directly on the official courier website.',
    },
  },
  digital_arrest: {
    id: 'digital_arrest',
    label: 'Digital Arrest Scam',
    stages: [
      {
        id: 'accusation',
        nextMove: 'They may demand a video call and tell you to keep it secret.',
      },
      {
        id: 'isolation',
        nextMove: 'They may ask you to move money for verification.',
      },
    ],
    defaultNextMove: 'They may demand a video call and tell you to keep it secret.',
    actions: {
      high: 'Do not pay or join a video call. Hang up and call a family member.',
      caution:
        'Police never conduct arrests or verification on video calls. Hang up and talk to someone you trust.',
      no_known_signs: 'Real police never ask for money or video calls to clear a case.',
    },
  },
  kyc_bank: {
    id: 'kyc_bank',
    label: 'Bank / KYC Scam',
    stages: [
      {
        id: 'block_warning',
        nextMove: 'They may send a link or ask you to install an app.',
      },
      {
        id: 'link',
        nextMove: 'They may ask for your OTP, PIN, or card details.',
      },
    ],
    defaultNextMove: 'They may send a link or ask you to install an app.',
    actions: {
      high: 'Do not tap any link or share any code. Call your bank using the number on the back of your card.',
      caution: 'Do not tap links in this message. Open your official bank app directly to check.',
      no_known_signs:
        'Never share OTPs, PINs, or passwords with anyone, even if they claim to be from your bank.',
    },
    actionsNoLink: {
      high: 'Do not share any code or details. Call your bank using the number on the back of your card.',
      caution: 'Do not reply or share any details. Open your official bank app directly to check.',
    },
  },
  job_task: {
    id: 'job_task',
    label: 'Task / Job Scam',
    stages: [
      {
        id: 'offer',
        nextMove: 'They may give small tasks and a small payout to build trust.',
      },
      {
        id: 'bait',
        nextMove: 'They may ask for a deposit to unlock bigger earnings.',
      },
    ],
    defaultNextMove: 'They may give small tasks and a small payout to build trust.',
    actions: {
      high: 'Do not send any deposit or fee. Stop replying and block the contact.',
      caution:
        'Real jobs never ask you to pay money to earn money. Do not pay any registration fee.',
      no_known_signs: 'Be careful with unsolicited job offers that promise easy daily income.',
    },
  },
  investment: {
    id: 'investment',
    label: 'Investment / Trading Scam',
    stages: [
      {
        id: 'invite',
        nextMove: 'They may show fake profits in a group or app.',
      },
      {
        id: 'deposit',
        nextMove: 'They may block withdrawal until you pay a fee.',
      },
    ],
    defaultNextMove: 'They may show fake profits in a group or app.',
    actions: {
      high: 'Do not send any more money or fees. Leave the group and block the sender.',
      caution:
        'Be wary of guaranteed returns. Verify any investment platform with SEBI before paying.',
      no_known_signs: 'No legitimate investment guarantees fast, risk-free returns.',
    },
  },
  unknown: {
    id: 'unknown',
    label: 'Suspicious Approach',
    stages: [],
    defaultNextMove: 'They may ask for money, codes, or personal details.',
    actions: {
      high: 'Do not pay, tap links, or share codes. Talk to a family member before doing anything.',
      caution: 'Slow down and verify through an official number or someone you trust.',
      no_known_signs: 'No known scam signs found. Still, never share OTPs, PINs, or passwords.',
    },
    actionsNoLink: {
      high: 'Do not pay or share codes. Talk to a family member before doing anything.',
    },
  },
};

export function resolvePlaybookOutput(
  playbook: PlaybookId,
  stageId: string | null,
  level: Level,
  signals: SignalId[],
  hasLink = true,
): { nextMove: string; action: string; stageId: string | null } {
  const def = PLAYBOOKS[playbook] ?? PLAYBOOKS.unknown;
  const matchedStage = stageId ? def.stages.find((s) => s.id === stageId) : undefined;
  const resolvedStage = matchedStage ?? def.stages[0] ?? null;
  const nextMove = resolvedStage ? resolvedStage.nextMove : def.defaultNextMove;

  let action = (!hasLink && def.actionsNoLink?.[level]) || def.actions[level];
  if (
    level === 'high' &&
    (signals.includes('payment_request') || signals.includes('upfront_fee')) &&
    playbook !== 'digital_arrest'
  ) {
    action = `${action} If you already sent money, call 1930 now.`;
  }

  return {
    nextMove,
    action,
    stageId: resolvedStage ? resolvedStage.id : null,
  };
}
