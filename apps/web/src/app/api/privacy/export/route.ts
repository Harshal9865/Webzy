import { NextResponse, type NextRequest } from 'next/server';
import { buildDpdpExportPayload, logEvent } from '@webzy/core';
import { guardMutationRequest } from '../../../../../../../infra/security/requestGuard';
import { getAuthSessionState } from '../../../../../../../infra/supabase/auth';
import { getSupabaseEnv } from '../../../../../../../infra/supabase/env';
import { createSupabaseAdminClient } from '../../../../../../../infra/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'privacy_export',
      maxHits: 5,
      windowSeconds: 3600,
      skipOriginCheck: true,
    });
    if (guard) return guard;

    if (!getSupabaseEnv().adminConfigured) {
      return NextResponse.json(
        { error: 'Data export requires database configuration.' },
        { status: 503 },
      );
    }

    const session = await getAuthSessionState();
    if (!session.user) {
      return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });
    }

    const userId = session.user.id;
    const email = (session.user.email || '').trim().toLowerCase();
    const admin = createSupabaseAdminClient();

    const [
      { data: profileRow },
      { data: consentRows },
      { data: draftRows },
      { data: orderRows },
      { data: siteRows },
      { data: assetRows },
      { data: customReqRows },
    ] = await Promise.all([
      admin
        .from('profiles')
        .select('id, email, full_name, phone, role, created_at')
        .eq('id', userId)
        .maybeSingle(),
      admin
        .from('consent_records')
        .select('id, consent_type, accepted_at, ip_hash, policy_version')
        .eq('user_id', userId)
        .order('accepted_at', { ascending: false }),
      admin
        .from('drafts')
        .select('id, theme_id, language, content_json, created_at, updated_at, expires_at, converted_order_id')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false }),
      admin
        .from('orders')
        .select(
          'id, draft_id, provider, provider_order_id, amount_paise, currency, status, invoice_no, tax_breakdown, buyer_name, buyer_email, created_at, paid_at',
        )
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      admin
        .from('sites')
        .select('id, order_id, slug, status, hidden, is_lifetime, reveal_at, expires_at, free_edit_until, views_count, created_at, content_json')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false }),
      admin
        .from('assets')
        .select('id, mime_type, bytes, status, created_at')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false }),
      email
        ? admin
            .from('custom_requests')
            .select('id, occasion, budget_tier, status, target_date, quoted_amount_inr, created_at')
            .eq('requester_email', email)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    ]);

    const payload = buildDpdpExportPayload({
      profile: (profileRow as Record<string, unknown> | null) ?? {
        id: userId,
        email: session.user.email || null,
      },
      consents: (consentRows as Array<Record<string, unknown>>) || [],
      drafts: (draftRows as Array<Record<string, unknown>>) || [],
      orders: (orderRows as Array<Record<string, unknown>>) || [],
      sites: (siteRows as Array<Record<string, unknown>>) || [],
      assets: ((assetRows || []) as Array<{
        id: string;
        mime_type?: string | null;
        bytes?: number | null;
        status?: string;
        created_at?: string;
      }>).map((a) => ({
        id: a.id,
        mimeType: a.mime_type ?? null,
        bytes: a.bytes ?? null,
        status: a.status ?? 'unknown',
        createdAt: a.created_at ?? '',
      })),
      customRequests: (customReqRows as Array<Record<string, unknown>>) || [],
    });

    logEvent('info', 'web.privacy.data_exported', { userId });

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="webzy-dpdp-export-${userId.slice(0, 8)}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    logEvent('error', 'web.privacy.export_exception', {
      message: err instanceof Error ? err.message.slice(0, 120) : 'unknown',
    });
    return NextResponse.json(
      { error: 'Unable to export account data right now. Please retry.' },
      { status: 500 },
    );
  }
}
