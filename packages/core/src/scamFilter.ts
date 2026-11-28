import { WebzyError } from './logger';

/**
 * Ready-made scam & abuse filter (Section 7 C-13, Section 18, Section 19):
 * Blocks external links, phone numbers, UPI IDs, IFSC codes, and emails
 * inside ready-made themes (allowing `whatsappPhone` only on business themes).
 */

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const INDIC_DIGIT_RE =
  /[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0C66-\u0C6F\u0CE6-\u0CEF]/g;

function normalizeIndicDigit(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0x0966 && code <= 0x096f) return String(code - 0x0966); // Devanagari
  if (code >= 0x09e6 && code <= 0x09ef) return String(code - 0x09e6); // Bengali
  if (code >= 0x0a66 && code <= 0x0a6f) return String(code - 0x0a66); // Gurmukhi
  if (code >= 0x0ae6 && code <= 0x0aef) return String(code - 0x0ae6); // Gujarati
  if (code >= 0x0c66 && code <= 0x0c6f) return String(code - 0x0c66); // Telugu
  if (code >= 0x0ce6 && code <= 0x0cef) return String(code - 0x0ce6); // Kannada
  return ch;
}

const SCHEME_OR_LINK_RE = /(?:https?:\/\/|upi:\/\/|tel:|mailto:|javascript:|data:|www\.)/i;
const SHORTENER_OR_SOCIAL_DOMAIN_RE =
  /\b(?:bit\.ly|tinyurl\.com|t\.me|wa\.me|youtu\.be|rb\.gy|goo\.gl|Instagram\.com|Telegram\.me)\b/i;
const BARE_DOMAIN_RE =
  /\b[a-z0-9][a-z0-9-]{1,30}(?:\.|\s*(?:\[dot\]|\(dot\))\s*)(?:com|co\.in|org|net|xyz|ly|io|app|shop|online|site)\b/i;
const OBFUSCATED_AMBIGUOUS_TLD_RE =
  /\b[a-z0-9][a-z0-9-]{1,30}\s*(?:\[dot\]|\(dot\))\s*(?:in|me)\b/i;
const BARE_AMBIGUOUS_TLD_PATH_RE = /\b[a-z0-9][a-z0-9-]{0,30}\.(?:in|me)\/[^\s]+/i;
const BARE_AMBIGUOUS_TLD_RE =
  /\b(?:([a-z0-9][a-z0-9-]{0,30})\.)?([a-z0-9][a-z0-9-]{3,30})\.(?:in|me)\b/gi;
const COMMON_PROSE_BEFORE_IN_ME = new Set([
  'birthday',
  'anniversary',
  'forever',
  'always',
  'today',
  'tomorrow',
  'blessed',
  'family',
  'friends',
  'friend',
  'heart',
  'life',
  'love',
  'happy',
  'smile',
  'together',
  'darling',
  'sweetheart',
  'soon',
  'again',
  'here',
  'there',
  'home',
  'well',
  'best',
  'much',
  'more',
  'dear',
  'beta',
  'mummy',
  'papa',
  'didi',
  'bhaiya',
]);
const UPI_OR_EMAIL_RE = /\b[a-z0-9._-]{2,64}@[a-z][a-z0-9-]{1,20}(?:\.[a-z]{2,10})?\b/i;
const IFSC_RE = /\b[A-Z]{4}0[A-Z0-9]{6}\b/;
const FULL_DATE_DMY_RE =
  /\b(?:0?[1-9]|[12]\d|3[01])[-/.](?:0?[1-9]|1[0-2])[-/.](?:19|20)\d{2}\b/g;
const FULL_DATE_MDY_RE =
  /\b(?:0?[1-9]|1[0-2])[-/.](?:0?[1-9]|[12]\d|3[01])[-/.](?:19|20)\d{2}\b/g;
const FULL_DATE_YMD_RE =
  /\b(?:19|20)\d{2}[-/.](?:0?[1-9]|1[0-2])[-/.](?:0?[1-9]|[12]\d|3[01])\b/g;
const YEAR_RANGE_RE = /\b(?:19|20)\d{2}(?:\s*[-–—/]\s*(?:19|20)\d{2})+\b/g;
const PHONE_DIGITS_RE = /(?:\+?\d[\s.\-()]*){8,15}/g;
const INDIAN_MOBILE_RE = /^(?:91)?[6-9]\d{9}$/;

function hasAmbiguousBareDomain(text: string): boolean {
  if (OBFUSCATED_AMBIGUOUS_TLD_RE.test(text) || BARE_AMBIGUOUS_TLD_PATH_RE.test(text)) {
    return true;
  }
  BARE_AMBIGUOUS_TLD_RE.lastIndex = 0;
  let match: RegExpExecArray | null = BARE_AMBIGUOUS_TLD_RE.exec(text);
  while (match) {
    const subdomain = match[1];
    const label = (match[2] || '').toLowerCase();
    if (subdomain || /[0-9-]/.test(label) || !COMMON_PROSE_BEFORE_IN_ME.has(label)) {
      return true;
    }
    match = BARE_AMBIGUOUS_TLD_RE.exec(text);
  }
  return false;
}

export type ScamViolationType = 'url' | 'upi_or_email' | 'phone' | 'ifsc';

export interface ScamCheckResult {
  allowed: boolean;
  violation?: ScamViolationType;
  reason?: string;
}

export function normalizeScamCheckText(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(ZERO_WIDTH_RE, '')
    .replace(INDIC_DIGIT_RE, normalizeIndicDigit)
    .trim();
}

export function detectScamPatterns(
  raw: string,
  options: { allowPhone?: boolean } = {},
): ScamCheckResult {
  const normalized = normalizeScamCheckText(raw);
  if (!normalized) return { allowed: true };

  if (
    SCHEME_OR_LINK_RE.test(normalized) ||
    SHORTENER_OR_SOCIAL_DOMAIN_RE.test(normalized) ||
    BARE_DOMAIN_RE.test(normalized) ||
    hasAmbiguousBareDomain(normalized)
  ) {
    return {
      allowed: false,
      violation: 'url',
      reason: 'Website links and URLs are not allowed inside ready-made greetings.',
    };
  }

  if (UPI_OR_EMAIL_RE.test(normalized)) {
    return {
      allowed: false,
      violation: 'upi_or_email',
      reason: 'UPI IDs and email addresses are blocked for safety on ready-made pages.',
    };
  }

  if (IFSC_RE.test(normalized.toUpperCase())) {
    return {
      allowed: false,
      violation: 'ifsc',
      reason: 'Bank / IFSC details are not allowed on greeting pages.',
    };
  }

  if (!options.allowPhone) {
    const phoneScanText = normalized
      .replace(FULL_DATE_DMY_RE, ' ')
      .replace(FULL_DATE_MDY_RE, ' ')
      .replace(FULL_DATE_YMD_RE, ' ')
      .replace(YEAR_RANGE_RE, ' ');
    const matches = phoneScanText.match(PHONE_DIGITS_RE) || [];
    for (const candidate of matches) {
      const digits = candidate.replace(/\D/g, '');
      if (digits.length >= 10 || INDIAN_MOBILE_RE.test(digits)) {
        return {
          allowed: false,
          violation: 'phone',
          reason: 'Phone numbers cannot be included inside ready-made greeting text.',
        };
      }
    }
  }

  return { allowed: true };
}

export function validateBusinessWhatsappNumber(raw: string): string | null {
  const digits = normalizeScamCheckText(raw).replace(/\D/g, '');
  if (!digits) return null;
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `91${digits}`;
  }
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return digits;
  }
  throw new WebzyError('Enter a valid 10-digit Indian WhatsApp mobile number.', {
    code: 'INVALID_BUSINESS_WHATSAPP',
    statusCode: 400,
    retryable: true,
  });
}

export function assertSafeReadyMadeText(
  fieldLabel: string,
  value: string,
  options: { allowPhone?: boolean } = {},
): string {
  const cleaned = value.replace(/\r\n/g, '\n').trim();
  const check = detectScamPatterns(cleaned, options);
  if (!check.allowed) {
    throw new WebzyError(`${fieldLabel}: ${check.reason}`, {
      code: `CONTENT_BLOCKED_${(check.violation || 'POLICY').toUpperCase()}`,
      statusCode: 422,
      retryable: true,
    });
  }
  return cleaned;
}
