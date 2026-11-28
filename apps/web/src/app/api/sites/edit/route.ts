import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import {
  assertSafeReadyMadeText,
  getWebzyPublicConfig,
  logEvent,
  parseLanguageCode,
  validateBusinessWhatsappNumber,
  WebzyError,
} from '@webzy/core';
import { getThemeById, parseWeddingLanguage, type WeddingEventItem } from '@webzy/themes';
import { guardMutationRequest } from '../../../../../../../infra/security/requestGuard';
import { getAuthSessionState } from '../../../../../../../infra/supabase/auth';
import { createSupabaseAdminClient } from '../../../../../../../infra/supabase/server';

const UPI_VPA_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 1000);
    }
  } catch {
    // Reject non-HTTP(S) schemes such as javascript:, data:, blob:
  }
  return '';
}

function cleanText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  return raw.trim().slice(0, maxLen);
}

export async function PATCH(request: NextRequest | Request) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'site_edit',
      maxHits: 30,
      windowSeconds: 60,
    });
    if (guard) return guard;

    const session = await getAuthSessionState();
    if (!session.user) {
      return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });
    }
    if (session.profile?.is_banned) {
      return NextResponse.json({ error: 'Account restricted.' }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      siteId?: string;
      receiverName?: string;
      senderName?: string;
      relation?: string;
      headline?: string;
      message?: string;
      offerTag?: string;
      highlights?: Array<{ title?: string; detail?: string }>;
      language?: string;
      whatsappPhone?: string;
      pinAction?: 'keep' | 'set' | 'remove';
      secretPin?: string;
      weddingPatch?: {
        brideName?: string;
        groomName?: string;
        brideParents?: string;
        groomParents?: string;
        venueName?: string;
        venueCity?: string;
        rsvpWhatsappNumber?: string;
        shagunUpiId?: string;
        events?: Array<WeddingEventItem | Record<string, unknown>>;
      };
    };

    const siteId = typeof body.siteId === 'string' ? body.siteId.trim() : '';
    if (!siteId) {
      return NextResponse.json({ error: 'Missing siteId.' }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const { data: site } = await admin
      .from('sites')
      .select(
        'id, user_id, slug, content_json, addons_json, status, created_at, free_edit_until, edit_count, deleted_at, theme_versions(theme_id)',
      )
      .eq('id', siteId)
      .eq('user_id', session.user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!site) {
      return NextResponse.json({ error: 'Site not found.' }, { status: 404 });
    }

    if (site.status === 'removed' || site.status === 'expired') {
      return NextResponse.json({ error: 'Expired or removed pages cannot be edited.' }, { status: 409 });
    }

    const freeEditUntilMs = site.free_edit_until ? Date.parse(site.free_edit_until) : NaN;
    const createdAtMs = site.created_at ? Date.parse(site.created_at) : NaN;
    const isWithinEditWindow = !Number.isNaN(freeEditUntilMs)
      ? Date.now() <= freeEditUntilMs
      : !Number.isNaN(createdAtMs) && Date.now() - createdAtMs <= 48 * 60 * 60 * 1000;

    if (!isWithinEditWindow) {
      return NextResponse.json(
        { error: 'Your free edit window has ended.' },
        { status: 403 },
      );
    }

    const hasPinAddon =
      Array.isArray(site.addons_json) &&
      (site.addons_json.includes('pin') || site.addons_json.includes('secretPin'));

    if ((body.pinAction === 'set' || body.pinAction === 'remove') && !hasPinAddon) {
      return NextResponse.json(
        { error: 'Secret PIN Lock add-on was not purchased for this page.' },
        { status: 403 },
      );
    }

    const receiverName = (body.receiverName || '').trim().slice(0, 80);
    const senderName = (body.senderName || '').trim().slice(0, 100);
    const relation = (body.relation || '').trim().slice(0, 120);
    const headline = typeof body.headline === 'string' ? body.headline.trim().slice(0, 90) : undefined;
    const message = (body.message || '').trim().slice(0, 600);
    const offerTag = typeof body.offerTag === 'string' ? body.offerTag.trim().slice(0, 120) : undefined;
    const language = parseLanguageCode(body.language);
    const rawWhatsappPhone = typeof body.whatsappPhone === 'string' ? body.whatsappPhone.trim().slice(0, 20) : undefined;

    if (receiverName.length < 1 || message.length < 5) {
      return NextResponse.json(
        { error: 'Please fill recipient name and a message (at least 5 characters).' },
        { status: 400 },
      );
    }

    const themeRel = site.theme_versions as
      | { theme_id?: string }
      | Array<{ theme_id?: string }>
      | null;
    const themeId = Array.isArray(themeRel) ? themeRel[0]?.theme_id : themeRel?.theme_id;
    const cfg = getWebzyPublicConfig();
    const theme = themeId
      ? getThemeById(themeId, { includeMaanJao: cfg.flags.maanJaoTheme })
      : undefined;
    const isWedding = theme?.occasion === 'wedding';
    const allowsWhatsapp =
      theme?.occasion === 'business' ||
      Boolean(theme?.fields.some((f) => f.key === 'whatsappPhone'));

    assertSafeReadyMadeText('Recipient name', receiverName, { allowPhone: isWedding });
    if (senderName) {
      assertSafeReadyMadeText('Sender name', senderName, { allowPhone: isWedding });
    }
    if (relation) {
      assertSafeReadyMadeText('Relation', relation, { allowPhone: isWedding });
    }
    if (headline) {
      assertSafeReadyMadeText('Custom headline', headline, { allowPhone: isWedding });
    }
    assertSafeReadyMadeText('Message', message, { allowPhone: isWedding });
    if (theme?.occasion === 'business' && offerTag) {
      assertSafeReadyMadeText('Offer badge', offerTag);
    }

    let cleanedHighlights: Array<{ title: string; detail: string }> | undefined;
    if (Array.isArray(body.highlights)) {
      const sanitizedCards = body.highlights
        .slice(0, 4)
        .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object' && !Array.isArray(h)))
        .map((h, idx) => {
          const rawTitle = typeof h.title === 'string' ? h.title.trim().slice(0, 60) : '';
          const rawDetail = typeof h.detail === 'string' ? h.detail.trim().slice(0, 180) : '';
          return {
            title: rawTitle
              ? assertSafeReadyMadeText(`Card ${idx + 1} title`, rawTitle, { allowPhone: isWedding })
              : '',
            detail: rawDetail
              ? assertSafeReadyMadeText(`Card ${idx + 1} note`, rawDetail, { allowPhone: isWedding })
              : '',
          };
        });
      cleanedHighlights = sanitizedCards.some((c) => c.title || c.detail) ? sanitizedCards : [];
    }

    let normalizedWhatsappPhone: string | undefined;
    if (allowsWhatsapp && rawWhatsappPhone !== undefined) {
      normalizedWhatsappPhone = rawWhatsappPhone
        ? validateBusinessWhatsappNumber(rawWhatsappPhone) || ''
        : '';
    }

    const previousContent = (site.content_json as Record<string, unknown>) || {};
    let updatedWeddingData = previousContent.weddingData;
    if (isWedding) {
      const prevWedding =
        previousContent.weddingData &&
          typeof previousContent.weddingData === 'object' &&
          !Array.isArray(previousContent.weddingData)
          ? (previousContent.weddingData as Record<string, unknown>)
          : {};
      const coupleParts = receiverName.split(/\s*(?:&|and|\+|संग)\s*/i).filter(Boolean);
      const mappedWeddingLang = parseWeddingLanguage(language);
      const wp = body.weddingPatch;
      const nextBride = (
        cleanText(wp?.brideName, 50) ||
        (coupleParts[0] || '').trim().slice(0, 50) ||
        (typeof prevWedding.brideName === 'string' ? prevWedding.brideName.slice(0, 50) : '')
      );
      const nextGroom = (
        cleanText(wp?.groomName, 50) ||
        (coupleParts[1] || '').trim().slice(0, 50) ||
        (typeof prevWedding.groomName === 'string' ? prevWedding.groomName.slice(0, 50) : '')
      );
      const nextBrideParents = cleanText(wp?.brideParents, 100);
      const nextGroomParents = cleanText(wp?.groomParents, 100);
      const nextVenueName = cleanText(wp?.venueName, 80);
      const nextVenueCity = cleanText(wp?.venueCity, 80);

      if (nextBride) assertSafeReadyMadeText('Bride name', nextBride, { allowPhone: true });
      if (nextGroom) assertSafeReadyMadeText('Groom name', nextGroom, { allowPhone: true });
      if (nextBrideParents) assertSafeReadyMadeText('Bride parents', nextBrideParents, { allowPhone: true });
      if (nextGroomParents) assertSafeReadyMadeText('Groom parents', nextGroomParents, { allowPhone: true });
      if (nextVenueName) assertSafeReadyMadeText('Venue name', nextVenueName, { allowPhone: true });
      if (nextVenueCity) assertSafeReadyMadeText('Venue city', nextVenueCity, { allowPhone: true });

      const prevVenue =
        prevWedding.venueHighlight &&
          typeof prevWedding.venueHighlight === 'object' &&
          !Array.isArray(prevWedding.venueHighlight)
          ? (prevWedding.venueHighlight as Record<string, unknown>)
          : {};
      const prevRsvp =
        prevWedding.rsvp &&
          typeof prevWedding.rsvp === 'object' &&
          !Array.isArray(prevWedding.rsvp)
          ? (prevWedding.rsvp as Record<string, unknown>)
          : {};
      const prevShagun =
        prevWedding.shagun &&
          typeof prevWedding.shagun === 'object' &&
          !Array.isArray(prevWedding.shagun)
          ? (prevWedding.shagun as Record<string, unknown>)
          : {};

      let shagunPatch: Record<string, unknown> | undefined;
      if (typeof wp?.shagunUpiId === 'string') {
        const trimmedUpi = wp.shagunUpiId.trim();
        if (trimmedUpi) {
          if (!UPI_VPA_RE.test(trimmedUpi)) {
            return NextResponse.json(
              { error: 'Please enter a valid UPI ID (e.g. name@upi).' },
              { status: 400 },
            );
          }
          shagunPatch = {
            ...prevShagun,
            enabled: true,
            upiId: trimmedUpi.slice(0, 60),
          };
        } else {
          shagunPatch = {
            ...prevShagun,
            enabled: false,
            upiId: '',
          };
        }
      }

      let sanitizedEvents: Array<Record<string, unknown>> | undefined;
      if (Array.isArray(wp?.events) && wp.events.length > 0) {
        sanitizedEvents = wp.events
          .slice(0, 8)
          .filter((ev): ev is Record<string, unknown> => Boolean(ev && typeof ev === 'object' && !Array.isArray(ev)))
          .map((item) => {
            const dressCode = cleanText(item.dressCode, 120);
            const palette = Array.isArray(item.eventDressPalette)
              ? item.eventDressPalette
                .filter((c): c is string => typeof c === 'string' && /^#[0-9A-Fa-f]{3,8}$/.test(c.trim()))
                .map((c) => c.trim())
                .slice(0, 6)
              : undefined;
            return {
              id: cleanText(item.id, 64) ?? '',
              title: cleanText(item.title, 120) ?? '',
              dateTime: cleanText(item.dateTime, 64) ?? '',
              venueName: cleanText(item.venueName, 120) ?? '',
              address: cleanText(item.address, 200) ?? '',
              mapUrl: sanitizeHttpUrl(item.mapUrl),
              ...(dressCode !== undefined ? { dressCode } : {}),
              ...(palette !== undefined ? { eventDressPalette: palette } : {}),
              iconKey: cleanText(item.iconKey, 32) ?? 'ganesha',
            };
          });
      }

      const sanitizedRsvpWa =
        typeof wp?.rsvpWhatsappNumber === 'string'
          ? wp.rsvpWhatsappNumber.replace(/[^0-9+]/g, '').slice(0, 20)
          : undefined;

      updatedWeddingData = {
        ...prevWedding,
        ...(mappedWeddingLang ? { language: mappedWeddingLang } : {}),
        ...(nextBride ? { brideName: nextBride } : {}),
        ...(nextGroom ? { groomName: nextGroom } : {}),
        ...(nextBride && nextGroom ? { couple: `${nextBride} & ${nextGroom}` } : {}),
        ...(nextBrideParents !== undefined
          ? { brideParents: nextBrideParents }
          : senderName
            ? { brideParents: senderName.slice(0, 100) }
            : {}),
        ...(nextGroomParents !== undefined ? { groomParents: nextGroomParents } : {}),
        ...(typeof body.relation === 'string' ? { familyBlessingLine: relation } : {}),
        personalMessage: message,
        ...(nextVenueName !== undefined || nextVenueCity !== undefined
          ? {
            venueHighlight: {
              ...prevVenue,
              mapUrl: sanitizeHttpUrl(prevVenue.mapUrl),
              ...(nextVenueName !== undefined ? { name: nextVenueName } : {}),
              ...(nextVenueCity !== undefined ? { city: nextVenueCity } : {}),
            },
          }
          : {}),
        ...(sanitizedRsvpWa !== undefined
          ? {
            rsvp: {
              ...prevRsvp,
              whatsappNumber: sanitizedRsvpWa,
            },
          }
          : {}),
        ...(shagunPatch ? { shagun: shagunPatch } : {}),
        ...(sanitizedEvents && sanitizedEvents.length > 0 ? { events: sanitizedEvents } : {}),
      };
    }

    const pinPatch: Record<string, unknown> = {};
    if (body.pinAction === 'set') {
      const cleanPin = typeof body.secretPin === 'string' ? body.secretPin.replace(/\D/g, '') : '';
      if (cleanPin.length !== 4) {
        return NextResponse.json(
          { error: 'Please enter a valid 4-digit numeric PIN.' },
          { status: 400 },
        );
      }
      const pinSalt =
        typeof previousContent.pinSalt === 'string' && previousContent.pinSalt
          ? previousContent.pinSalt
          : site.id;
      pinPatch.pinSalt = pinSalt;
      pinPatch.secretPinHash = crypto
        .createHash('sha256')
        .update(`webzy-pin:${pinSalt}:${cleanPin}`)
        .digest('hex');
      pinPatch.secretPinEnabled = true;
    } else if (body.pinAction === 'remove') {
      pinPatch.pinSalt = null;
      pinPatch.secretPinHash = null;
      pinPatch.secretPinEnabled = false;
    }

    const nextContent: Record<string, unknown> = {
      ...previousContent,
      receiverName,
      senderName,
      relation,
      ...(headline !== undefined ? { headline } : {}),
      message,
      ...(theme?.occasion === 'business' && offerTag !== undefined ? { offerTag } : {}),
      ...(cleanedHighlights !== undefined ? { highlights: cleanedHighlights } : {}),
      language,
      ...(allowsWhatsapp && normalizedWhatsappPhone !== undefined
        ? { whatsappPhone: normalizedWhatsappPhone }
        : {}),
      ...(updatedWeddingData ? { weddingData: updatedWeddingData } : {}),
      ...pinPatch,
    };

    const nextRevision = (site.edit_count ?? 0) + 1;
    const { error: revError } = await admin.from('site_revisions').insert({
      site_id: site.id,
      revision_no: nextRevision,
      edited_by: session.user.id,
      previous_content_json: previousContent,
      new_content_json: nextContent,
    });

    if (revError) {
      logEvent('error', 'web.site.edit_revision_insert_failed', {
        siteId: site.id,
        dbCode: revError.code || 'unknown',
      });
      return NextResponse.json(
        { error: 'Unable to save edit history right now. Please retry.' },
        { status: 500 },
      );
    }

    const { error: updateError } = await admin
      .from('sites')
      .update({
        content_json: nextContent,
        edit_count: nextRevision,
        last_edited_at: new Date().toISOString(),
      })
      .eq('id', site.id);

    if (updateError) {
      logEvent('error', 'web.site.edit_update_failed', {
        siteId: site.id,
        dbCode: updateError.code || 'unknown',
      });
      return NextResponse.json(
        { error: 'Unable to save edits right now. Please retry.' },
        { status: 500 },
      );
    }

    logEvent('info', 'web.site.edited_free_window', {
      siteId: site.id,
      revisionNo: nextRevision,
    });

    return NextResponse.json({
      ok: true,
      slug: site.slug,
      editCount: nextRevision,
      secretPinEnabled: Boolean(
        typeof nextContent.secretPinHash === 'string' && nextContent.secretPinHash.length >= 32,
      ),
    });
  } catch (err) {
    if (err instanceof WebzyError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode },
      );
    }
    const message = err instanceof Error ? err.message : 'Unable to save edits right now.';
    logEvent('warn', 'web.site.edit_error', { message: message.slice(0, 80) });
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
