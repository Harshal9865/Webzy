import { NextResponse, type NextRequest } from 'next/server';
import { detectScamPatterns, logEvent } from '@webzy/core';
import {
  guardMutationRequest,
  verifyPinUnlockCookie,
} from '../../../../../../../../infra/security/requestGuard';
import { getSupabaseEnv } from '../../../../../../../../infra/supabase/env';
import { createSupabaseAdminClient } from '../../../../../../../../infra/supabase/server';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'site_reply',
      maxHits: 10,
      windowSeconds: 300,
    });
    if (guard) return guard;

    if (!getSupabaseEnv().adminConfigured) {
      return NextResponse.json({ error: 'Service unavailable.' }, { status: 503 });
    }

    const { slug } = await context.params;
    if (!slug || !/^[A-Za-z0-9_-]{6,64}$/.test(slug)) {
      return NextResponse.json({ error: 'Invalid link.' }, { status: 400 });
    }

    const body = (await request.json().catch(() => ({}))) as { replyText?: string };
    const cleanReply = typeof body.replyText === 'string' ? body.replyText.trim() : '';
    if (cleanReply.length < 1 || cleanReply.length > 160) {
      return NextResponse.json({ error: 'Please enter a short reply (1-160 characters).' }, { status: 400 });
    }

    const scam = detectScamPatterns(cleanReply);
    if (!scam.allowed) {
      return NextResponse.json({ error: 'Reply contains restricted links or text.' }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const { data: site } = await admin
      .from('sites')
      .select(
        'id, status, hidden, reply_text, replied_at, deleted_at, reveal_at, is_lifetime, expires_at, content_json',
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
      return NextResponse.json({ error: 'This page cannot accept replies right now.' }, { status: 404 });
    }

    const nowMs = Date.now();
    const isExpired =
      site.status === 'expired' ||
      (!site.is_lifetime &&
        Boolean(site.expires_at) &&
        Date.parse(String(site.expires_at)) <= nowMs);
    if (isExpired) {
      return NextResponse.json({ error: 'This page has expired.' }, { status: 410 });
    }

    const isScheduledReady =
      site.status === 'scheduled' &&
      Boolean(site.reveal_at) &&
      Date.parse(String(site.reveal_at)) <= nowMs;
    if (site.status !== 'live' && !isScheduledReady) {
      return NextResponse.json({ error: 'This page cannot accept replies right now.' }, { status: 404 });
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
        return NextResponse.json(
          { error: 'Please unlock this page with the PIN first.' },
          { status: 401 },
        );
      }
    }

    if (site.replied_at) {
      return NextResponse.json({ ok: true, alreadyReplied: true, replyText: site.reply_text });
    }

    const nowIso = new Date(nowMs).toISOString();
    const { data: updatedSite, error: updateErr } = await admin
      .from('sites')
      .update({
        reply_text: cleanReply,
        replied_at: nowIso,
      })
      .eq('id', site.id)
      .is('replied_at', null)
      .select('id, reply_text')
      .maybeSingle();

    if (updateErr) {
      logEvent('warn', 'web.site.reply_update_error', {
        siteId: site.id,
        code: updateErr.code || 'unknown',
      });
      return NextResponse.json({ error: 'Unable to save reply right now.' }, { status: 500 });
    }

    if (!updatedSite) {
      const { data: latest } = await admin
        .from('sites')
        .select('reply_text')
        .eq('id', site.id)
        .maybeSingle();
      return NextResponse.json({
        ok: true,
        alreadyReplied: true,
        replyText: latest?.reply_text || cleanReply,
      });
    }

    await admin.from('site_events').insert({
      site_id: site.id,
      type: 'reply',
      meta: { replyText: cleanReply },
    });

    logEvent('info', 'web.site.reply_saved', { siteId: site.id });
    return NextResponse.json({ ok: true, replyText: updatedSite.reply_text || cleanReply });
  } catch (err) {
    logEvent('warn', 'web.site.reply_error', {
      message: err instanceof Error ? err.message.slice(0, 80) : 'unknown',
    });
    return NextResponse.json({ error: 'Unable to save reply right now.' }, { status: 500 });
  }
}
