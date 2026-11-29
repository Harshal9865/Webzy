import { describe, expect, it } from 'vitest';
import {
  buildAnonymizedEmailHash,
  buildDpdpExportPayload,
  buildOrderAnonymizationPatch,
  DPDP_DELETE_CONFIRM_PHRASE,
  isValidDeleteConfirmationPhrase,
  sanitizeContentJsonForDeletion,
} from '../privacy';

describe('@webzy/core DPDP privacy helpers', () => {
  it('anonymizes user orders deterministically without keeping PII', () => {
    const patch = buildOrderAnonymizationPatch('user-abc-123');
    expect(patch.user_id).toBeNull();
    expect(patch.buyer_name).toBe('Deleted User');
    expect(patch.buyer_phone).toBeNull();
    expect(patch.buyer_email).toBe(buildAnonymizedEmailHash('user-abc-123'));
    expect(patch.buyer_email).toMatch(/^deleted\+[a-f0-9]{12}@redacted\.invalid$/);
  });

  it('scrubs site and draft content JSON while keeping only language metadata', () => {
    const scrubbed = sanitizeContentJsonForDeletion({
      receiverName: 'Riya',
      senderName: 'Aarav',
      message: 'Happy Birthday!',
      photos: ['https://example.com/p1.jpg'],
      language: 'hi',
    });
    expect(scrubbed.erased).toBe(true);
    expect(scrubbed.language).toBe('hi');
    expect(scrubbed.receiverName).toBeUndefined();
    expect(scrubbed.photos).toBeUndefined();
  });

  it('omits cryptographic hashes from DPDP export payloads and validates deletion confirmation', () => {
    const exported = buildDpdpExportPayload({
      profile: { id: 'u1', email: 'user@example.com' },
      consents: [],
      drafts: [{ id: 'd1', draft_token_hash: 'secret_hash', theme_id: 'birthday-confetti-01' }],
      orders: [{ id: 'o1', amount_paise: 4900 }],
      sites: [{ id: 's1', slug: 'demo-slug', pin_hash: 'bcrypt_hash' }],
      assets: [{ id: 'a1', mimeType: 'image/webp', bytes: 12000, status: 'ready', createdAt: '2026-11-29T00:00:00Z' }],
      customRequests: [],
    });

    const drafts = exported.drafts as Array<Record<string, unknown>>;
    const sites = exported.sites as Array<Record<string, unknown>>;
    expect(drafts[0].draft_token_hash).toBeUndefined();
    expect(sites[0].pin_hash).toBeUndefined();
    expect(exported.legalNotice).toBe('DRAFT — VERIFY WITH LAWYER / CA');

    expect(isValidDeleteConfirmationPhrase(DPDP_DELETE_CONFIRM_PHRASE)).toBe(true);
    expect(isValidDeleteConfirmationPhrase(' delete my account ')).toBe(true);
    expect(isValidDeleteConfirmationPhrase('delete')).toBe(false);
    expect(isValidDeleteConfirmationPhrase(null)).toBe(false);
  });
});
