function stripUrlQueryAndFragment(text: string): string {
  return text.replace(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi, (rawUrl) => {
    try {
      const parsed = new URL(rawUrl);
      return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
    } catch {
      return rawUrl.split(/[?#]/)[0] ?? rawUrl;
    }
  });
}

export function redactText(text: string): string {
  let result = stripUrlQueryAndFragment(text);

  // Email addresses first (contains a dot in domain)
  result = result.replace(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g, '[EMAIL]');

  // UPI IDs (no dot in handle)
  result = result.replace(/\b[a-zA-Z0-9._-]+@[a-zA-Z0-9-]+\b/g, '[UPI]');

  // PAN (e.g., ABCDE1234F)
  result = result.replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g, '[PAN]');

  // Explicit bank account numbers before generic card/digit rules
  result = result.replace(
    /\b(?:a\/c|acct|account(?:\s+no\.?|\s+number)?)\s*[:#-]?\s*\d{6,18}\b/gi,
    'account [ACCOUNT]',
  );

  // Card numbers (13 to 19 digits, optionally separated by spaces or hyphens)
  result = result.replace(/\b\d(?:[ -]?\d){12,18}\b/g, (match) => {
    const digits = match.replace(/\D/g, '');
    return digits.length >= 13 && digits.length <= 19 ? '[CARD]' : match;
  });

  // Aadhaar (12 digits, e.g., 1234 5678 9012 or 1234-5678-9012 or 123456789012)
  result = result.replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[AADHAAR]');

  // Standalone 11-18 digit bank account numbers
  result = result.replace(/\b\d{11,18}\b/g, '[ACCOUNT]');

  // Phone numbers (Indian/international)
  result = result.replace(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,5}\b/g,
    (match) => {
      const digits = match.replace(/\D/g, '');
      if (digits.length >= 10 && digits.length <= 13) {
        return '[PHONE]';
      }
      return match;
    },
  );

  // OTPs / PINs near keywords (4 to 8 digits)
  result = result.replace(
    /\b(otp|one[\s-]?time[\s-]?password|pin|cvv|passcode|verification\s+code)\b(\s*(?:is|:|-)?\s*)\d{4,8}\b/gi,
    '$1$2[OTP]',
  );
  result = result.replace(
    /\b\d{4,8}\b(?=\s+(?:is\s+your\s+)?(?:otp|pin|verification\s+code)\b)/gi,
    '[OTP]',
  );

  return result;
}
