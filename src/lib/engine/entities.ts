import type { Entities } from '../types';

const CLAIMED_ORG_PATTERNS: Array<{ name: string; pattern: RegExp }> = [
  { name: 'FedEx', pattern: /\bfedex\b/i },
  { name: 'DHL', pattern: /\bdhl\b/i },
  { name: 'Blue Dart', pattern: /\bblue\s*dart\b/i },
  { name: 'India Post', pattern: /\bindia\s*post\b/i },
  { name: 'DTDC', pattern: /\bdtdc\b/i },
  { name: 'Mumbai Police', pattern: /\bmumbai\s*police\b/i },
  { name: 'Delhi Police', pattern: /\bdelhi\s*police\b/i },
  { name: 'CBI', pattern: /\bcbi\b|\bcentral\s+bureau\s+of\s+investigation\b/i },
  { name: 'NCB', pattern: /\bncb\b|\bnarcotics\s+control\s+bureau\b/i },
  { name: 'TRAI', pattern: /\btrai\b|\btelecom\s+regulatory\b/i },
  { name: 'Customs', pattern: /\bcustoms\b/i },
  { name: 'Income Tax', pattern: /\bincome\s*tax\b/i },
  { name: 'RBI', pattern: /\brbi\b|\breserve\s+bank\b/i },
  { name: 'SBI', pattern: /\bsbi\b|\bstate\s+bank\s+of\s+india\b/i },
  { name: 'HDFC', pattern: /\bhdfc\b/i },
  { name: 'ICICI', pattern: /\bicici\b/i },
  { name: 'Axis Bank', pattern: /\baxis\s*bank\b/i },
  { name: 'Kotak', pattern: /\bkotak\b/i },
  { name: 'Paytm', pattern: /\bpaytm\b/i },
  { name: 'PhonePe', pattern: /\bphonepe\b/i },
  { name: 'Google Pay', pattern: /\bgoogle\s*pay\b|\bgpay\b/i },
  { name: 'Amazon', pattern: /\bamazon\b/i },
  { name: 'Flipkart', pattern: /\bflipkart\b/i },
  { name: 'EPFO', pattern: /\bepfo\b/i },
  { name: 'UIDAI', pattern: /\buidai\b/i },
];

const PHONE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,5}/g;
const UPI_REGEX = /\b([a-zA-Z0-9._-]+@[a-zA-Z0-9-]+)(?![a-zA-Z0-9.-]*\.[a-zA-Z]{2,})\b/g;
const URL_REGEX = /\b(?:https?:\/\/|www\.)[^\s<>"{}|\\^`[\]]+/gi;
const BARE_DOMAIN_REGEX =
  /\b(?:[a-zA-Z0-9-]+\.)+(?:com|in|org|net|co|io|ly|me|xyz|info|biz|top|click|link|example|gov\.in|nic\.in|co\.in)\b/gi;

function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13) return null;
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return digits;
  }
  if (digits.length === 10 && /^555/.test(digits)) {
    // Allow fictional 555 numbers in samples/tests
    return digits;
  }
  return digits.length >= 10 ? digits : null;
}

export function extractEntities(text: string): Entities {
  const phonesSet = new Set<string>();
  const upiSet = new Set<string>();
  const domainsSet = new Set<string>();

  for (const match of text.matchAll(UPI_REGEX)) {
    upiSet.add(match[1].toLowerCase());
  }

  for (const match of text.matchAll(URL_REGEX)) {
    const rawUrl = match[0];
    try {
      const normalized = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`;
      const parsed = new URL(normalized);
      if (parsed.hostname) {
        domainsSet.add(parsed.hostname.toLowerCase());
      }
    } catch {
      // Ignore malformed URLs
    }
  }

  for (const match of text.matchAll(BARE_DOMAIN_REGEX)) {
    const domain = match[0].toLowerCase();
    // Avoid matching email domains if preceded by @
    const idx = match.index ?? 0;
    if (idx > 0 && text[idx - 1] === '@') continue;
    domainsSet.add(domain);
  }

  for (const match of text.matchAll(PHONE_REGEX)) {
    const norm = normalizePhone(match[0]);
    if (norm) {
      phonesSet.add(norm);
    }
  }

  let claimedOrg: string | undefined;
  for (const org of CLAIMED_ORG_PATTERNS) {
    if (org.pattern.test(text)) {
      claimedOrg = org.name;
      break;
    }
  }

  return {
    phones: Array.from(phonesSet),
    upiIds: Array.from(upiSet),
    domains: Array.from(domainsSet),
    ...(claimedOrg ? { claimedOrg } : {}),
  };
}
