import type { AiAssessment, Analysis, Signal } from '../types';
import { resolvePlaybookOutput } from './playbooks';
import { scoreToLevel } from './rules';

function isEvidenceInInput(evidence: string, inputTexts: string[]): boolean {
  const needle = evidence.trim().toLowerCase();
  if (!needle) return false;
  return inputTexts.some((txt) => txt.toLowerCase().includes(needle));
}

export function mergeAi(
  local: Analysis,
  ai: AiAssessment | null,
  inputTexts?: string | string[],
  hasLink?: boolean,
): Analysis {
  if (!ai) {
    return local;
  }

  const clampedAiRisk = Math.max(0, Math.min(100, Math.round(ai.risk)));
  const score = Math.max(local.score, Math.round(0.4 * local.score + 0.6 * clampedAiRisk));
  const level = scoreToLevel(score);

  const preferAiPlaybook =
    (local.playbook === 'unknown' && ai.playbook !== 'unknown') ||
    (clampedAiRisk > local.score && ai.playbook !== 'unknown');

  const playbook = preferAiPlaybook ? ai.playbook : local.playbook;
  const stageId = preferAiPlaybook ? ai.stageId : local.stageId;

  const normalizedInputs =
    inputTexts === undefined
      ? null
      : Array.isArray(inputTexts)
        ? inputTexts
        : [inputTexts];

  const validAiSignals = ai.signals.filter((sig) => {
    if (sig.id === 'suspicious_link' && hasLink === false) {
      return false;
    }
    if (normalizedInputs !== null && !isEvidenceInInput(sig.evidence, normalizedInputs)) {
      return false;
    }
    return true;
  });

  const seenSignals = new Set<string>();
  const mergedSignals: Signal[] = [];
  for (const sig of [...local.signals, ...validAiSignals]) {
    if (!seenSignals.has(sig.id)) {
      seenSignals.add(sig.id);
      mergedSignals.push(sig);
    }
  }

  const resolvedHasLink =
    hasLink !== undefined ? hasLink : mergedSignals.some((s) => s.id === 'suspicious_link');

  const resolved = resolvePlaybookOutput(
    playbook,
    stageId,
    level,
    mergedSignals.map((s) => s.id),
    resolvedHasLink,
  );

  return {
    score,
    level,
    playbook,
    stageId: resolved.stageId,
    signals: mergedSignals,
    nextMove: resolved.nextMove,
    action: resolved.action,
    explanation: ai.explanation,
    aiUsed: true,
  };
}
