import { describe, expect, it } from 'vitest';
import { mergeAi } from '@/lib/engine/merge';
import { runRules } from '@/lib/engine/rules';
import type { AiAssessment } from '@/lib/types';

describe('mergeAi', () => {
  it('returns local analysis unchanged when AI is null', () => {
    const local = runRules('Your SBI account will be blocked. Update KYC at https://bit.ly/abc');
    const merged = mergeAi(local, null);
    expect(merged).toEqual(local);
    expect(merged.aiUsed).toBe(false);
  });

  it('never allows AI to lower the local risk score', () => {
    const local = runRules(
      'Mumbai Police Cyber Crime Branch: arrest warrant issued. Join a WhatsApp video call and do not tell anyone.',
    );
    const ai: AiAssessment = {
      risk: 10,
      playbook: 'unknown',
      stageId: null,
      signals: [],
      explanation: 'Looks harmless.',
    };
    const merged = mergeAi(local, ai);
    expect(merged.score).toBe(local.score);
    expect(merged.aiUsed).toBe(true);
    expect(merged.playbook).toBe('digital_arrest');
  });

  it('raises risk when AI score is higher and adopts AI playbook when local is unknown', () => {
    const local = runRules('Hey, can you send me a quick favour?');
    expect(local.playbook).toBe('unknown');
    const ai: AiAssessment = {
      risk: 80,
      playbook: 'job_task',
      stageId: 'bait',
      signals: [{ id: 'upfront_fee', evidence: 'quick favour' }],
      explanation: 'Matches advance-fee task scam phrasing.',
    };
    const merged = mergeAi(local, ai);
    expect(merged.score).toBe(48);
    expect(merged.level).toBe('caution');
    expect(merged.playbook).toBe('job_task');
    expect(merged.nextMove).toContain('deposit');
  });
});
