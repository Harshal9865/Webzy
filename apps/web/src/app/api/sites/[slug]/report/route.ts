import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { logEvent } from '@webzy/core';
import {
  extractClientIp,
  guardMutationRequest,
} from '../../../../../../../../infra/security/requestGuard';
import { getSupabaseEnv } from '../../../../../../../../infra/supabase/env';
import { createSupabaseAdminClient } from '../../../../../../../../infra/supabase/server';

const ALLOWED_REASONS = [
  'Spam or scam content',
  'Harassment or unwanted contact',
  'Privacy concern or unauthorized photo',
  'Inappropriate content',
] as const;

const EPHEMERAL_REPORT_SALT = crypto.randomBytes(32).toString('hex');

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'site_report',
      maxHits: 5,
      windowSeconds: 600,
    });
    if (guard) return guard;

    if (!getSupabaseEnv().adminConfigured) {
      return NextResponse.json({ error: 'Service unavailable.' }, { status: 503 });
    }

    const { slug } = await context.params;
    if (!slug || !/^[A-Za-z0-9_-]{6,64}$/.test(slug)) {
      return NextResponse.json({ error: 'Invalid link.' }, { status: 400 });
    }

    const body = (await request.json().catch(() => ({}))) as { reason?: string };
    const rawReason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 120) : '';
    const reason = rawReason || ALLOWED_REASONS[0];

    const admin = createSupabaseAdminClient();
    const { data: site } = await admin
      .from('sites')
      .select('id, status, hidden, deleted_at, expires_at, is_lifetime, reveal_at')
      .eq('slug', slug)
      .maybeSingle();

    if (!site || site.deleted_at || site.status === 'removed') {
      return NextResponse.json({ error: 'Page not found.' }, { status: 404 });
    }

    const nowMs = Date.now();
    const isExpired =
      site.status === 'expired' ||
      (!site.is_lifetime &&
        Boolean(site.expires_at) &&
        Date.parse(String(site.expires_at)) <= nowMs);
    if (isExpired) {
      return NextResponse.json({ error: 'This page has already expired.' }, { status: 410 });
    }

    if (
      site.status === 'scheduled' &&
      site.reveal_at &&
      Date.parse(String(site.reveal_at)) > nowMs
    ) {
      return NextResponse.json({ error: 'This page is not live yet.' }, { status: 403 });
    }

    const ip = extractClientIp(request);
    const ua = request.headers.get('user-agent') || 'unknown';
    const salt =
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
      process.env.RATE_LIMIT_SALT?.trim() ||
      EPHEMERAL_REPORT_SALT;
    const deviceHash = crypto
      .createHmac('sha256', salt)
      .update(`${ip}|${ua.slice(0, 120)}`)
      .digest('hex');

    await admin.from('reports').upsert(
      {
        site_id: site.id,
        reason,
        status: 'pending',
        device_hash: deviceHash,
      },
      { onConflict: 'site_id,device_hash', ignoreDuplicates: true },
    );

    // Instant safety auto-hide on report (Section 19 & Trust rule)
    await admin
      .from('sites')
      .update({
        hidden: true,
        status: 'hidden',
      })
      .eq('id', site.id);

    await admin.from('site_events').insert({
      site_id: site.id,
      type: 'report',
      meta: { reason },
    });

    await admin.from('moderation_log').insert({
      who: null,
      what: 'auto_hidden_site',
      why: `Reported by receiver (${reason}) for site ${site.id}`,
    });

    logEvent('warn', 'web.site.reported_and_hidden', { siteId: site.id, reason });
    return NextResponse.json({ ok: true, hidden: true });
  } catch (err) {
    logEvent('warn', 'web.site.report_error', {
      message: err instanceof Error ? err.message.slice(0, 80) : 'unknown',
    });
    return NextResponse.json({ error: 'Could not submit report.' }, { status: 500 });
  }
}
