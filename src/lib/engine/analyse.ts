import type { LocalAnalysisResult } from '../types';
import { extractEntities } from './entities';
import { redactText } from './redact';
import { runRules } from './rules';

export function analyseLocal(text: string): LocalAnalysisResult {
  const entities = extractEntities(text);
  const redactedText = redactText(text);
  const analysis = runRules(text);

  return {
    analysis,
    entities,
    redactedText,
  };
}
