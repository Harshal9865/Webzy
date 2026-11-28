import { NextResponse, type NextRequest } from 'next/server';
import { detectScamPatterns, logEvent } from '@webzy/core';
import { isWeddingTemplateId, WEDDING_MOCKS_BY_SLUG } from '@webzy/themes';
import {
  guardMutationRequest,
  verifyPinUnlockCookie,
} from '../../../../../../../infra/security/requestGuard';
import { getSupabaseEnv } from '../../../../../../../infra/supabase/env';
import { createSupabaseAdminClient } from '../../../../../../../infra/supabase/server';

export const dynamic = 'force-dynamic';

const INDIAN_MOBILE_RE = /^(?:\+?91[\s-]?)?[6-9]\d{9}$/;
const EXTRA_DEMO_SLUGS = new Set([
  'demo',
  'wedding-demo',
  'emerald',
  'royal-red',
  'royal-blue',
  'temple-gold',
  'rose-ivory',
  'christian-ivory',
]);

function isDemoWeddingSlug(slug: string): boolean {
  if (!slug) return true;
  const normalized = slug.toLowerCase();
  return (
    EXTRA_DEMO_SLUGS.has(normalized) ||
    normalized in WEDDING_MOCKS_BY_SLUG ||
    isWeddingTemplateId(normalized)
  );
}

interface RsvpPayload {
  slug?: unknown;
  siteId?: unknown;
  guestName?: unknown;
  phone?: unknown;
  attending?: unknown;
  guestCount?: unknown;
  guestsCount?: unknown;
  mealPreference?: unknown;
  wishes?: unknown;
  message?: unknown;
}

export async function POST(request: NextRequest) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'wedding_rsvp',
      maxHits: 10,
      windowSeconds: 300,
    });
    if (guard) return guard;

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid RSVP payload.' },
        { status: 400 },
      );
    }

    const body = rawBody as RsvpPayload;

    if (typeof body.guestName !== 'string') {
      return NextResponse.json(
        { ok: false, error: 'Please enter your name or family name.' },
        { status: 400 },
      );
    }
    if (
      (body.slug !== undefined && typeof body.slug !== 'string') ||
      (body.siteId !== undefined && typeof body.siteId !== 'string') ||
      (body.phone !== undefined && body.phone !== null && typeof body.phone !== 'string') ||
      (body.wishes !== undefined && body.wishes !== null && typeof body.wishes !== 'string') ||
      (body.message !== undefined && body.message !== null && typeof body.message !== 'string')
    ) {
      return NextResponse.json(
        { ok: false, error: 'Invalid RSVP field format.' },
        { status: 400 },
      );
    }

    const guestName = body.guestName.trim().slice(0, 80);
    const slug = typeof body.slug === 'string' ? body.slug.trim().slice(0, 64) : '';
    const siteId = typeof body.siteId === 'string' ? body.siteId.trim().slice(0, 64) : '';
    const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';

    if (!guestName || guestName.length < 2) {
      return NextResponse.json(
        { ok: false, error: 'Please enter your name or family name.' },
        { status: 400 },
      );
    }

    const nameCheck = detectScamPatterns(guestName);
    if (!nameCheck.allowed) {
      return NextResponse.json(
        { ok: false, error: 'Guest name contains restricted links or characters.' },
        { status: 400 },
      );
    }

    if (rawPhone && !INDIAN_MOBILE_RE.test(rawPhone)) {
      return NextResponse.json(
        { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' },
        { status: 400 },
      );
    }

    if (
      body.attending !== undefined &&
      typeof body.attending !== 'boolean' &&
      body.attending !== 'yes' &&
      body.attending !== 'no'
    ) {
      return NextResponse.json(
        { ok: false, error: 'Invalid attendance selection.' },
        { status: 400 },
      );
    }

    const rawCountVal = body.guestsCount ?? body.guestCount;
    if (
      rawCountVal !== undefined &&
      rawCountVal !== null &&
      (typeof rawCountVal !== 'number' || !Number.isFinite(rawCountVal))
    ) {
      return NextResponse.json(
        { ok: false, error: 'Invalid guest count.' },
        { status: 400 },
      );
    }

    if (
      body.mealPreference !== undefined &&
      body.mealPreference !== null &&
      body.mealPreference !== 'veg' &&
      body.mealPreference !== 'jain' &&
      body.mealPreference !== 'nonveg'
    ) {
      return NextResponse.json(
        { ok: false, error: 'Invalid meal preference.' },
        { status: 400 },
      );
    }

    const cleanPhone = rawPhone ? rawPhone.replace(/\D/g, '').slice(-10) : undefined;
    const isDeclining = body.attending === 'no' || body.attending === false;
    const attending: 'yes' | 'no' = isDeclining ? 'no' : 'yes';
    const guestCount =
      attending === 'yes'
        ? Math.min(10, Math.max(1, Math.floor(typeof rawCountVal === 'number' ? rawCountVal : 1)))
        : 0;
    const mealPreference =
      attending === 'no' || body.mealPreference === null
        ? null
        : body.mealPreference === 'jain' || body.mealPreference === 'nonveg'
          ? body.mealPreference
          : 'veg';

    const rawNote =
      typeof body.wishes === 'string'
        ? body.wishes
        : typeof body.message === 'string'
          ? body.message
          : '';
    const noteText = rawNote.trim().slice(0, 400);

    if (noteText) {
      const noteCheck = detectScamPatterns(noteText, { allowPhone: true });
      if (!noteCheck.allowed) {
        return NextResponse.json(
          { ok: false, error: 'Your note contains restricted links or payment details.' },
          { status: 400 },
        );
      }
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const rsvpEntry = {
      id: `rsvp_${nowMs.toString(36)}`,
      slug: slug || 'demo',
      guestName,
      ...(cleanPhone ? { phone: cleanPhone } : {}),
      attending,
      guestCount,
      guestsCount: guestCount,
      mealPreference,
      wishes: noteText,
      message: noteText,
      recordedAt: nowIso,
      submittedAt: nowIso,
    };

    if (!siteId && isDemoWeddingSlug(slug)) {
      return NextResponse.json({
        ok: true,
        rsvp: rsvpEntry,
      });
    }

    if (!getSupabaseEnv().adminConfigured) {
      return NextResponse.json(
        { ok: false, error: 'RSVP service is temporarily unavailable.' },
        { status: 503 },
      );
    }

    try {
      const admin = createSupabaseAdminClient();
      const query = admin
        .from('sites')
        .select(
          'id, slug, status, hidden, expires_at, is_lifetime, reveal_at, content_json, theme_versions(theme_id)',
        )
        .is('deleted_at', null);
      const { data: site, error: siteErr } = siteId
        ? await query.eq('id', siteId).maybeSingle()
        : await query.eq('slug', slug).maybeSingle();

      if (siteErr) {
        logEvent('warn', 'web.weddings.rsvp_lookup_failed', {
          code: siteErr.code || 'unknown',
        });
        return NextResponse.json(
          { ok: false, error: 'Could not verify invitation right now. Please try again.' },
          { status: 503 },
        );
      }

      if (!site || site.hidden || site.status === 'hidden' || site.status === 'removed') {
        return NextResponse.json(
          { ok: false, error: 'Wedding invitation not found.' },
          { status: 404 },
        );
      }

      const isExpired =
        site.status === 'expired' ||
        (!site.is_lifetime &&
          Boolean(site.expires_at) &&
          Date.parse(String(site.expires_at)) <= nowMs);
      if (isExpired) {
        return NextResponse.json(
          { ok: false, error: 'This wedding invitation has expired.' },
          { status: 410 },
        );
      }

      if (
        site.status === 'scheduled' &&
        site.reveal_at &&
        Date.parse(String(site.reveal_at)) > nowMs
      ) {
        return NextResponse.json(
          { ok: false, error: 'This wedding invitation has not opened yet.' },
          { status: 403 },
        );
      }

      if (site.status !== 'live' && site.status !== 'scheduled') {
        return NextResponse.json(
          { ok: false, error: 'This wedding invitation is not accepting RSVPs right now.' },
          { status: 404 },
        );
      }

      const existingContent =
        site.content_json && typeof site.content_json === 'object'
          ? (site.content_json as Record<string, unknown>)
          : {};

      const themeRel = site.theme_versions as
        | { theme_id?: string }
        | Array<{ theme_id?: string }>
        | null;
      const themeId = Array.isArray(themeRel) ? themeRel[0]?.theme_id : themeRel?.theme_id;
      const isWeddingSite = themeId
        ? isWeddingTemplateId(themeId)
        : Boolean(existingContent.weddingData && typeof existingContent.weddingData === 'object');
      if (!isWeddingSite) {
        return NextResponse.json(
          { ok: false, error: 'This page does not accept wedding RSVPs.' },
          { status: 400 },
        );
      }

      const siteSlug = typeof site.slug === 'string' && site.slug ? site.slug : slug;
      if (
        typeof existingContent.secretPinHash === 'string' &&
        existingContent.secretPinHash.length >= 32
      ) {
        const unlockCookie = request.cookies.get(`webzy_unlock_${siteSlug}`)?.value;
        if (
          !verifyPinUnlockCookie({
            token: unlockCookie,
            slug: siteSlug,
            expectedHash: existingContent.secretPinHash,
            nowMs,
          })
        ) {
          return NextResponse.json(
            { ok: false, error: 'Please unlock this invitation with the PIN first.' },
            { status: 401 },
          );
        }
      }

      const persistedEntry = {
        ...rsvpEntry,
        slug: siteSlug,
      };

      const { error: rpcErr } = await admin.rpc('append_wedding_rsvp', {
        p_site_id: site.id,
        p_entry: persistedEntry,
      });

      if (rpcErr) {
        const prevList = Array.isArray(existingContent.rsvpResponses)
          ? existingContent.rsvpResponses
          : [];
        const nextList = [...prevList, persistedEntry].slice(-500);
        const { error: updErr } = await admin
          .from('sites')
          .update({
            content_json: {
              ...existingContent,
              rsvpResponses: nextList,
            },
          })
          .eq('id', site.id);

        if (updErr) {
          logEvent('warn', 'web.weddings.rsvp_persist_failed', {
            siteId: site.id,
            rpcCode: rpcErr.code || 'unknown',
            dbCode: updErr.code || 'unknown',
          });
          return NextResponse.json(
            { ok: false, error: 'Could not save your RSVP right now. Please try again.' },
            { status: 500 },
          );
        }
      }

      return NextResponse.json({
        ok: true,
        rsvp: persistedEntry,
      });
    } catch (dbErr) {
      logEvent('warn', 'web.weddings.rsvp_persist_failed', {
        message: dbErr instanceof Error ? dbErr.message.slice(0, 120) : 'unknown',
      });
      return NextResponse.json(
        { ok: false, error: 'Could not save your RSVP right now. Please try again.' },
        { status: 500 },
      );
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Could not process RSVP right now.' },
      { status: 400 },
    );
  }
}
