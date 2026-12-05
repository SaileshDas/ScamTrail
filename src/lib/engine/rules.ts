import type { Level, PlaybookId, Signal, SignalId } from '../types';
import { extractEntities } from './entities';
import { resolvePlaybookOutput } from './playbooks';

export const SIGNAL_WEIGHTS: Record<SignalId, number> = {
  remote_access_app: 40,
  apk_download: 40,
  legal_threat: 30,
  credential_request: 30,
  upfront_fee: 30,
  authority_impersonation: 25,
  secrecy_isolation: 25,
  payment_request: 25,
  suspicious_link: 25,
  account_block_threat: 25,
  unrealistic_return: 20,
  video_call_demand: 20,
  urgency: 15,
};

const OFFICIAL_DOMAINS = new Set([
  'sbi.co.in',
  'onlinesbi.sbi',
  'hdfcbank.com',
  'icicibank.com',
  'axisbank.com',
  'kotak.com',
  'paytm.com',
  'phonepe.com',
  'amazon.in',
  'amazon.com',
  'flipkart.com',
  'fedex.com',
  'dhl.com',
  'bluedart.com',
  'indiapost.gov.in',
  'cybercrime.gov.in',
  'sancharsaathi.gov.in',
  'uidai.gov.in',
  'incometax.gov.in',
  'rbi.org.in',
  'trai.gov.in',
  'epfindia.gov.in',
]);

const SHORTENER_DOMAINS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'rebrand.ly',
  'cutt.ly',
  'shorturl.at',
  'rb.gy',
  'tiny.cc',
]);

const BRAND_NAMES = [
  'sbi',
  'hdfc',
  'icici',
  'axis',
  'kotak',
  'paytm',
  'phonepe',
  'gpay',
  'fedex',
  'dhl',
  'bluedart',
  'indiapost',
  'customs',
  'trai',
  'uidai',
  'aadhaar',
  'epfo',
  'amazon',
  'flipkart',
  'rbi',
  'police',
];

export function isOfficialDomain(domain: string): boolean {
  const host = domain.toLowerCase().replace(/^www\./, '');
  if (OFFICIAL_DOMAINS.has(host)) return true;
  if (host.endsWith('.gov.in') || host.endsWith('.nic.in')) return true;
  for (const official of OFFICIAL_DOMAINS) {
    if (host.endsWith(`.${official}`)) return true;
  }
  return false;
}

function detectSuspiciousLink(text: string): string | null {
  const urlMatches = text.match(/\b(?:https?:\/\/|www\.)[^\s<>"{}|\\^`[\]]+/gi) ?? [];
  const bareMatches =
    text.match(
      /\b(?:[a-zA-Z0-9-]+\.)+(?:com|in|org|net|co|io|ly|me|xyz|info|biz|top|click|link|example)\b/gi,
    ) ?? [];

  const candidates = [...urlMatches, ...bareMatches];
  for (const raw of candidates) {
    if (raw.includes('@') && /^https?:\/\//i.test(raw)) {
      return raw;
    }
    try {
      const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      const parsed = new URL(normalized);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

      if (SHORTENER_DOMAINS.has(host)) return raw;
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return raw;
      if (host.includes('xn--')) return raw;

      if (!isOfficialDomain(host)) {
        for (const brand of BRAND_NAMES) {
          if (host.includes(brand)) return raw;
        }
      }
    } catch {
      // Ignore malformed
    }
  }
  return null;
}

const NEGATION_CREDENTIAL_REGEX =
  /\b(?:do\s+not|don't|never|not|avoid)\s+(?:ever\s+)?(?:share|give|send|tell|disclose|enter)\b[^.?!\n]{0,40}\b(?:otp|pin|password|cvv|passcode)\b/i;

const SIGNAL_PATTERNS: Array<{ id: Exclude<SignalId, 'suspicious_link'>; pattern: RegExp }> = [
  {
    id: 'remote_access_app',
    pattern: /\b(?:anydesk|teamviewer|quicksupport|rustdesk|ammyy|screen\s*share\s*app)\b/i,
  },
  {
    id: 'apk_download',
    pattern: /\.apk\b|\b(?:download|install)\s+(?:this|the)?\s*app\b|\bapk\s+file\b/i,
  },
  {
    id: 'legal_threat',
    pattern:
      /\b(?:digital\s+arrest|arrest\s+warrant|warrant\s+issued|case\s+registered|fir\s+registered|money\s+laundering|narcotics|illegal\s+items|drugs\s+found|court\s+summons|non-bailable)\b/i,
  },
  {
    id: 'credential_request',
    pattern:
      /\b(?:share|send|enter|provide|verify|confirm|tell\s+me)\b[^.?!\n]{0,35}\b(?:otp|pin|password|cvv|card\s+details|aadhaar\s+number|pan\s+number)\b|\b(?:otp|pin|cvv)\s+(?:is\s+required|needed)\b/i,
  },
  {
    id: 'upfront_fee',
    pattern:
      /\b(?:registration\s+fee|processing\s+fee|security\s+deposit|verification\s+fee|unlock\s+earnings|pay\s+a\s+fee|tax\s+before\s+withdrawal|deposit\s+to\s+withdraw)\b/i,
  },
  {
    id: 'authority_impersonation',
    pattern:
      /\b(?:mumbai\s+police|delhi\s+police|cyber\s+crime\s+branch|cbi\s+officer|ncb\s+officer|narcotics\s+control|trai\s+officer|customs\s+officer|income\s+tax\s+department|rbi\s+official|inspector|sub-inspector|deputy\s+commissioner)\b/i,
  },
  {
    id: 'secrecy_isolation',
    pattern:
      /\b(?:do\s+not\s+tell\s+anyone|keep\s+(?:this|it)\s+secret|don't\s+inform\s+family|stay\s+on\s+(?:the\s+)?call|do\s+not\s+disconnect|locked\s+in\s+(?:a\s+)?room|nobody\s+should\s+know)\b/i,
  },
  {
    id: 'payment_request',
    pattern:
      /\b(?:transfer\s+money|send\s+money|pay\s+now|upi\s+transfer|move\s+funds|safe\s+account|rbi\s+verification\s+account|pay\s+₹?\s*\d+|rs\.?\s*\d+\s+immediately)\b/i,
  },
  {
    id: 'account_block_threat',
    pattern:
      /\b(?:account\s+(?:will\s+be\s+)?(?:blocked|suspended|frozen|closed)|kyc\s+(?:pending|expired|update\s+immediately)|sim\s+(?:will\s+be\s+)?(?:blocked|disconnected)|pan\s+card\s+(?:blocked|suspended))\b/i,
  },
  {
    id: 'unrealistic_return',
    pattern:
      /\b(?:guaranteed\s+(?:profit|return|income)|double\s+your\s+money|earn\s+₹?\s*\d{4,}\s*(?:daily|per\s+day)|100%\s+profit|risk[\s-]?free\s+returns?)\b/i,
  },
  {
    id: 'video_call_demand',
    pattern:
      /\b(?:join\s+(?:a\s+)?video\s+call|skype\s+call|whatsapp\s+video\s+call|stay\s+on\s+video|camera\s+on\s+for\s+statement)\b/i,
  },
  {
    id: 'urgency',
    pattern:
      /\b(?:within\s+\d+\s+(?:minutes?|hours?)|immediately|urgent|act\s+now|last\s+warning|final\s+notice|today\s+only|expires?\s+soon)\b/i,
  },
];

export function scoreToLevel(score: number): Level {
  if (score >= 60) return 'high';
  if (score >= 30) return 'caution';
  return 'no_known_signs';
}

export function detectSignals(text: string, extractedDomains?: string[]): Signal[] {
  const signals: Signal[] = [];
  const hasNegatedCredential = NEGATION_CREDENTIAL_REGEX.test(text);

  for (const rule of SIGNAL_PATTERNS) {
    if (rule.id === 'credential_request' && hasNegatedCredential) {
      continue;
    }
    const match = text.match(rule.pattern);
    if (match) {
      signals.push({ id: rule.id, evidence: match[0].trim() });
    }
  }

  const domains = extractedDomains ?? extractEntities(text).domains;
  if (domains.length > 0) {
    const badLink = detectSuspiciousLink(text);
    if (badLink) {
      signals.push({ id: 'suspicious_link', evidence: badLink });
    }
  }

  return signals;
}

export function computeScore(signals: Signal[]): number {
  const uniqueIds = new Set(signals.map((s) => s.id));
  let total = 0;
  for (const id of uniqueIds) {
    total += SIGNAL_WEIGHTS[id] ?? 0;
  }
  if (
    uniqueIds.has('authority_impersonation') &&
    (uniqueIds.has('legal_threat') || uniqueIds.has('secrecy_isolation'))
  ) {
    total += 15;
  }
  return Math.min(100, total);
}

export function classifyPlaybook(
  text: string,
  signals: Signal[],
): { playbook: PlaybookId; stageId: string | null } {
  const ids = new Set(signals.map((s) => s.id));

  if (
    /\b(?:fedex|dhl|blue\s*dart|india\s*post|dtdc|parcel|courier|customs)\b/i.test(text) &&
    (ids.has('legal_threat') || ids.has('authority_impersonation') || ids.has('payment_request') || ids.has('suspicious_link') || /\b(?:held|seized|illegal|customs)\b/i.test(text))
  ) {
    const stageId =
      ids.has('authority_impersonation') || ids.has('video_call_demand')
        ? 'escalation'
        : 'parcel_alert';
    return { playbook: 'courier_parcel', stageId };
  }

  if (
    ids.has('authority_impersonation') ||
    ids.has('legal_threat') ||
    ids.has('video_call_demand') ||
    ids.has('secrecy_isolation')
  ) {
    const stageId =
      ids.has('payment_request') || ids.has('secrecy_isolation') ? 'isolation' : 'accusation';
    return { playbook: 'digital_arrest', stageId };
  }

  if (
    ids.has('account_block_threat') ||
    (/\b(?:kyc|bank|sbi|hdfc|icici|axis|pan|upi|sim)\b/i.test(text) &&
      (ids.has('credential_request') || ids.has('suspicious_link') || ids.has('apk_download') || ids.has('remote_access_app')))
  ) {
    const stageId =
      ids.has('credential_request') || ids.has('suspicious_link') ? 'link' : 'block_warning';
    return { playbook: 'kyc_bank', stageId };
  }

  if (
    /\b(?:part[\s-]?time\s+job|work\s+from\s+home|like\s+videos|subscribe|rating\s+task|daily\s+task|telegram\s+task)\b/i.test(
      text,
    ) ||
    (ids.has('upfront_fee') && /\b(?:job|task|salary|earning)\b/i.test(text))
  ) {
    const stageId = ids.has('upfront_fee') || ids.has('payment_request') ? 'bait' : 'offer';
    return { playbook: 'job_task', stageId };
  }

  if (
    ids.has('unrealistic_return') ||
    (/\b(?:trading|crypto|stock\s+tip|vip\s+group|investment|profit)\b/i.test(text) &&
      (ids.has('upfront_fee') || ids.has('payment_request') || ids.has('suspicious_link')))
  ) {
    const stageId = ids.has('upfront_fee') || ids.has('payment_request') ? 'deposit' : 'invite';
    return { playbook: 'investment', stageId };
  }

  return { playbook: 'unknown', stageId: null };
}

export function runRules(text: string, extractedDomains?: string[]) {
  const domains = extractedDomains ?? extractEntities(text).domains;
  const signals = detectSignals(text, domains);
  const score = computeScore(signals);
  const level = scoreToLevel(score);
  const { playbook, stageId } = classifyPlaybook(text, signals);
  const hasLink = domains.length > 0;
  const resolved = resolvePlaybookOutput(
    playbook,
    stageId,
    level,
    signals.map((s) => s.id),
    hasLink,
  );

  return {
    score,
    level,
    playbook,
    stageId: resolved.stageId,
    signals,
    nextMove: resolved.nextMove,
    action: resolved.action,
    aiUsed: false,
  };
}
