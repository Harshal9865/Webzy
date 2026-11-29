import crypto from 'node:crypto';

export const DPDP_DELETE_CONFIRM_PHRASE = 'DELETE MY ACCOUNT';

/**
 * Generates a deterministic, non-reversible anonymized placeholder email for deleted accounts
 * so financial ledgers remain valid without keeping buyer PII.
 */
export function buildAnonymizedEmailHash(userId: string): string {
  const digest = crypto.createHash('sha256').update(`dpdp_anon:${userId}`).digest('hex').slice(0, 12);
  return `deleted+${digest}@redacted.invalid`;
}

/**
 * Anonymization patch for financial ledger rows (orders) retained for GST/Razorpay dispute compliance.
 */
export function buildOrderAnonymizationPatch(userId: string): {
  user_id: null;
  buyer_name: string;
  buyer_email: string;
  buyer_phone: null;
} {
  return {
    user_id: null,
    buyer_name: 'Deleted User',
    buyer_email: buildAnonymizedEmailHash(userId),
    buyer_phone: null,
  };
}

/**
 * Strips personal text, photos, and couple/guest payloads from site/draft JSON during account erasure.
 */
export function sanitizeContentJsonForDeletion(contentJson: unknown): Record<string, unknown> {
  if (!contentJson || typeof contentJson !== 'object' || Array.isArray(contentJson)) {
    return { erased: true };
  }
  const source = contentJson as Record<string, unknown>;
  return {
    erased: true,
    erasedAt: new Date().toISOString(),
    ...(typeof source.language === 'string' ? { language: source.language } : {}),
  };
}

export interface DpdpExportAssetSummary {
  id: string;
  mimeType: string | null;
  bytes: number | null;
  status: string;
  createdAt: string;
}

export interface DpdpExportInput {
  profile: Record<string, unknown> | null;
  consents: Array<Record<string, unknown>>;
  drafts: Array<Record<string, unknown>>;
  orders: Array<Record<string, unknown>>;
  sites: Array<Record<string, unknown>>;
  assets: DpdpExportAssetSummary[];
  customRequests: Array<Record<string, unknown>>;
  exportedAtIso?: string;
}

/**
 * Builds the structured DPDP Act 2023 export archive while omitting internal cryptographic hashes.
 */
export function buildDpdpExportPayload(input: DpdpExportInput): Record<string, unknown> {
  const safeDrafts = input.drafts.map((row) => {
    const rest = { ...row };
    delete rest.draft_token_hash;
    return rest;
  });

  const safeSites = input.sites.map((row) => {
    const rest = { ...row };
    delete rest.pin_hash;
    return rest;
  });

  return {
    schemaVersion: '1.0',
    exportedAt: input.exportedAtIso ?? new Date().toISOString(),
    governingLaw: 'Digital Personal Data Protection Act 2023 (DPDP), India',
    legalNotice: 'DRAFT — VERIFY WITH LAWYER / CA',
    profile: input.profile,
    consentRecords: input.consents,
    drafts: safeDrafts,
    orders: input.orders,
    sites: safeSites,
    uploadedMediaInventory: input.assets,
    customStudioRequests: input.customRequests,
  };
}

/**
 * Validates that the user typed the exact DPDP deletion confirmation phrase.
 */
export function isValidDeleteConfirmationPhrase(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  return raw.trim().toUpperCase() === DPDP_DELETE_CONFIRM_PHRASE;
}
