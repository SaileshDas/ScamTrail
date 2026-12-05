import type { TrailEvent, TrailResult } from '../types';
import { isOfficialDomain, scoreToLevel } from './rules';

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const SEVENTY_TWO_HOURS_MS = 72 * 60 * 60 * 1000;

function hasSharedEntity(a: TrailEvent, b: TrailEvent): boolean {
  if (a.entities.phones.some((p) => b.entities.phones.includes(p))) {
    return true;
  }
  if (a.entities.upiIds.some((u) => b.entities.upiIds.includes(u))) {
    return true;
  }
  const nonOfficialA = a.entities.domains.filter((d) => !isOfficialDomain(d));
  const nonOfficialB = new Set(b.entities.domains.filter((d) => !isOfficialDomain(d)));
  return nonOfficialA.some((d) => nonOfficialB.has(d));
}

function isContextualLink(current: TrailEvent, candidate: TrailEvent): boolean {
  if (current.analysis.score < 30 || candidate.analysis.score < 30) {
    return false;
  }
  const delta = Math.abs(current.createdAt - candidate.createdAt);
  if (delta > SEVENTY_TWO_HOURS_MS) {
    return false;
  }

  if (
    current.entities.claimedOrg &&
    candidate.entities.claimedOrg &&
    current.entities.claimedOrg === candidate.entities.claimedOrg
  ) {
    return true;
  }

  const courierToDigitalArrest =
    candidate.analysis.playbook === 'courier_parcel' &&
    current.analysis.playbook === 'digital_arrest';
  const digitalArrestFromCourier =
    current.analysis.playbook === 'courier_parcel' &&
    candidate.analysis.playbook === 'digital_arrest';

  return courierToDigitalArrest || digitalArrestFromCourier;
}

export function buildTrail(current: TrailEvent, history: TrailEvent[]): TrailResult {
  const linked = history
    .filter((item) => {
      if (item.id === current.id) return false;
      const ageMs = current.createdAt - item.createdAt;
      if (ageMs < 0 || ageMs > FOURTEEN_DAYS_MS) return false;
      return hasSharedEntity(current, item) || isContextualLink(current, item);
    })
    .sort((a, b) => a.createdAt - b.createdAt);

  const highestScore = Math.max(
    current.analysis.score,
    ...linked.map((item) => item.analysis.score),
  );
  const extraRiskItems = linked.filter((item) => item.analysis.score >= 30).length;
  const score = Math.min(100, highestScore + extraRiskItems * 10);

  return {
    score,
    level: scoreToLevel(score),
    linked,
  };
}
