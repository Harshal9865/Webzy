import { NextResponse, type NextRequest } from 'next/server';
import { logEvent } from '@webzy/core';
import {
  guardMutationRequest,
  verifyPinUnlockCookie,
} from '../../../../../../../../infra/security/requestGuard';
import { getSupabaseEnv } from '../../../../../../../../infra/supabase/env';
import { createSupabaseAdminClient } from '../../../../../../../../infra/supabase/server';

const BOT_UA_PATTERN =
  /whatsapp|facebookexternalhit|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|bot|crawler|spider/i;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'site_opened',
      maxHits: 30,
      windowSeconds: 300,
    });
    if (guard) return guard;

    if (!getSupabaseEnv().adminConfigured) {
      return NextResponse.json({ ok: false }, { status: 503 });
    }

    const ua = request.headers.get('user-agent') || '';
    if (BOT_UA_PATTERN.test(ua)) {
      return NextResponse.json({ ok: true, ignoredBot: true });
    }

    const { slug } = await context.params;
    if (!slug || !/^[A-Za-z0-9_-]{6,64}$/.test(slug)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const { data: site } = await admin
      .from('sites')
      .select(
        'id, status, hidden, first_opened_at, views_count, reveal_at, expires_at, is_lifetime, deleted_at, content_json',
      )
      .eq('slug', slug)
      .maybeSingle();

    if (
      !site ||
      site.deleted_at ||
      site.hidden ||
      site.status === 'hidden' ||
      site.status === 'removed'
    ) {
      return NextResponse.json({ ok: false }, { status: 404 });
    }

    const nowMs = Date.now();
    if (
      site.status === 'expired' ||
      (!site.is_lifetime &&
        Boolean(site.expires_at) &&
        Date.parse(String(site.expires_at)) <= nowMs)
    ) {
      return NextResponse.json({ ok: false }, { status: 410 });
    }

    if (site.status === 'scheduled' && site.reveal_at && Date.parse(String(site.reveal_at)) > nowMs) {
      return NextResponse.json({ ok: true, waitingReveal: true });
    }

    if (site.status !== 'live' && site.status !== 'scheduled') {
      return NextResponse.json({ ok: false }, { status: 404 });
    }

    const rawContent = (site.content_json as Record<string, unknown> | null) || {};
    if (typeof rawContent.secretPinHash === 'string' && rawContent.secretPinHash.length >= 32) {
      const unlockCookie = request.cookies.get(`webzy_unlock_${slug}`)?.value;
      if (
        !verifyPinUnlockCookie({
          token: unlockCookie,
          slug,
          expectedHash: rawContent.secretPinHash,
          nowMs,
        })
      ) {
        return NextResponse.json({ ok: false, error: 'PIN required.' }, { status: 401 });
      }
    }

    const shouldPromoteToLive =
      site.status === 'scheduled' &&
      Boolean(site.reveal_at) &&
      Date.parse(String(site.reveal_at)) <= nowMs;

    const nowIso = new Date(nowMs).toISOString();
    const updatePayload: {
      status?: 'live';
      first_opened_at: string;
      views_count: number;
    } = {
      first_opened_at: site.first_opened_at ?? nowIso,
      views_count: (site.views_count ?? 0) + 1,
    };
    if (shouldPromoteToLive) {
      updatePayload.status = 'live';
    }

    await Promise.all([
      admin.from('sites').update(updatePayload).eq('id', site.id),
      admin.from('site_events').insert({
        site_id: site.id,
        type: 'open',
        meta: { firstOpen: !site.first_opened_at },
      }),
    ]);

    return NextResponse.json({ ok: true, firstOpen: !site.first_opened_at });
  } catch (err) {
    logEvent('warn', 'web.site.opened_error', {
      message: err instanceof Error ? err.message.slice(0, 80) : 'unknown',
    });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
