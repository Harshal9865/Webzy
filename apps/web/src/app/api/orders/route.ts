import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import {
  type AddonId,
  computeOrderPricingPaise,
  expandThemeAddons,
  getWebzyPublicConfig,
  isValidityAddonId,
  logEvent,
  parseLanguageCode,
  resolveThemeBaseValidityDays,
  VALIDITY_TARGET_DAYS,
  validateCheckoutConsent,
  validateProfileInput,
  WebzyError,
} from '@webzy/core';
import { getThemeById } from '@webzy/themes';
import { getAuthSessionState } from '../../../../../../infra/supabase/auth';
import { getSupabaseEnv } from '../../../../../../infra/supabase/env';
import {
  createSupabaseMockStatusStore,
} from '../../../../../../infra/supabase/payments';
import { resolvePaymentProviderInstance } from '@webzy/core/server';
import { guardMutationRequest } from '../../../../../../infra/security/requestGuard';
import { createSupabaseAdminClient } from '../../../../../../infra/supabase/server';

export async function POST(request: NextRequest) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'order_create',
      maxHits: 20,
      windowSeconds: 60,
    });
    if (guard) return guard;

    if (!getSupabaseEnv().adminConfigured) {
      return NextResponse.json(
        { error: 'Supabase is not configured yet.', retryable: false },
        { status: 503 },
      );
    }

    const cfg = getWebzyPublicConfig();
    if (cfg.payButtonDisabled) {
      return NextResponse.json(
        { error: 'Payments are temporarily paused in this environment.', retryable: false },
        { status: 403 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      draftToken?: string;
      addons?: unknown;
      secretPin?: unknown;
      fullName?: string;
      phone?: string;
      idempotencyKey?: unknown;
      consent?: {
        ageOrParentConfirmed?: boolean;
        termsAndRefundAccepted?: boolean;
        photoPermissionConfirmed?: boolean;
      };
    };

    if (!body.draftToken || !/^[A-Za-z0-9_-]{24,128}$/.test(body.draftToken)) {
      throw new WebzyError('Invalid or missing draft session.', {
        code: 'ORDER_INVALID_DRAFT',
        statusCode: 400,
      });
    }

    if (body.idempotencyKey !== undefined && typeof body.idempotencyKey !== 'string') {
      throw new WebzyError('Invalid idempotency key.', {
        code: 'ORDER_INVALID_IDEMPOTENCY_KEY',
        statusCode: 400,
      });
    }

    const admin = createSupabaseAdminClient();
    const tokenHash = crypto.createHash('sha256').update(body.draftToken).digest('hex');

    // Run session auth and draft lookup in parallel to shave a full network round-trip from checkout
    const [session, { data: draft }] = await Promise.all([
      getAuthSessionState(),
      admin
        .from('drafts')
        .select('id, theme_id, theme_version_id, user_id, language, content_json, reveal_at, timezone, expires_at')
        .eq('draft_token_hash', tokenHash)
        .is('deleted_at', null)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle(),
    ]);

    if (!session.user) {
      return NextResponse.json(
        { error: 'Please sign in to your account before paying.', code: 'AUTH_REQUIRED' },
        { status: 401 },
      );
    }
    if (session.profile?.is_banned) {
      return NextResponse.json(
        { error: 'Account access restricted. Contact support.' },
        { status: 403 },
      );
    }

    if (!draft) {
      throw new WebzyError('Your draft expired or could not be found.', {
        code: 'DRAFT_NOT_FOUND',
        statusCode: 404,
      });
    }

    if (draft.user_id && draft.user_id !== session.user.id) {
      return NextResponse.json(
        { error: 'This draft belongs to another account.', code: 'DRAFT_OWNERSHIP_CONFLICT' },
        { status: 403 },
      );
    }

    // Prevent double-charge if this draft already has a paid or published order for this user
    const { data: existingPaidOrder } = await admin
      .from('orders')
      .select('id, status, provider_order_id, amount_paise, provider')
      .eq('draft_id', draft.id)
      .eq('user_id', session.user.id)
      .in('status', ['paid', 'published'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingPaidOrder) {
      return NextResponse.json({
        orderId: existingPaidOrder.id,
        providerOrderId: existingPaidOrder.provider_order_id,
        amountPaise: existingPaidOrder.amount_paise,
        redirectUrl: `/success/${existingPaidOrder.id}`,
        idempotent: true,
      });
    }

    const theme = getThemeById(draft.theme_id, { includeMaanJao: cfg.flags.maanJaoTheme });
    if (!theme) {
      throw new WebzyError('Selected theme is unavailable.', {
        code: 'THEME_UNAVAILABLE',
        statusCode: 404,
      });
    }

    const baseContentSnapshot: Record<string, unknown> =
      draft.content_json &&
      typeof draft.content_json === 'object' &&
      !Array.isArray(draft.content_json)
        ? { ...(draft.content_json as Record<string, unknown>) }
        : {};
    baseContentSnapshot.language = parseLanguageCode(draft.language);

    // Validate required draft content before checkout
    const rawReceiverName =
      typeof baseContentSnapshot.receiverName === 'string'
        ? baseContentSnapshot.receiverName.trim()
        : '';
    const rawMessage =
      typeof baseContentSnapshot.message === 'string'
        ? baseContentSnapshot.message.trim()
        : '';

    if (theme.occasion === 'wedding') {
      const wd =
        baseContentSnapshot.weddingData &&
        typeof baseContentSnapshot.weddingData === 'object' &&
        !Array.isArray(baseContentSnapshot.weddingData)
          ? (baseContentSnapshot.weddingData as Record<string, unknown>)
          : null;
      const brideName =
        (typeof wd?.brideName === 'string' ? wd.brideName.trim() : '') ||
        (typeof baseContentSnapshot.brideName === 'string'
          ? baseContentSnapshot.brideName.trim()
          : '');
      const groomName =
        (typeof wd?.groomName === 'string' ? wd.groomName.trim() : '') ||
        (typeof baseContentSnapshot.groomName === 'string'
          ? baseContentSnapshot.groomName.trim()
          : '');
      const couple =
        (typeof wd?.couple === 'string' ? wd.couple.trim() : '') ||
        (typeof baseContentSnapshot.couple === 'string'
          ? baseContentSnapshot.couple.trim()
          : '');

      if (!brideName && !groomName && !rawReceiverName && !couple) {
        throw new WebzyError('Please add couple names in your draft before checking out.', {
          code: 'ORDER_INCOMPLETE_DRAFT',
          statusCode: 400,
        });
      }
    } else if (!rawReceiverName || !rawMessage) {
      throw new WebzyError(
        'Please add the receiver name and message in your draft before checking out.',
        {
          code: 'ORDER_INCOMPLETE_DRAFT',
          statusCode: 400,
        },
      );
    }

    // Ensure profile details & legal consents (Section 9)
    const cleanedProfile = validateProfileInput({
      fullName: body.fullName ?? session.profile?.full_name,
      phone: body.phone ?? session.profile?.phone ?? '',
    });

    // Validate selected addons strictly (exclude deprecated 'extend', respect pinLock flag, disallow multiple validity tiers)
    if (body.addons !== undefined && !Array.isArray(body.addons)) {
      throw new WebzyError('Invalid addons selection.', {
        code: 'ORDER_INVALID_ADDONS',
        statusCode: 400,
      });
    }

    const baseValidityDays = resolveThemeBaseValidityDays(theme.occasion, cfg.defaultValidityDays);
    const allowedAddons: AddonId[] = expandThemeAddons(theme.price.addons).filter(
      (id) =>
        id !== 'extend' &&
        (cfg.flags.pinLock || id !== 'pin') &&
        (!isValidityAddonId(id) || id === 'lifetime' || VALIDITY_TARGET_DAYS[id] > baseValidityDays),
    );
    const allowedAddonSet = new Set<string>(allowedAddons);
    const normalizedAddons: AddonId[] = [];
    const seenAddons = new Set<string>();

    for (const item of body.addons ?? []) {
      if (typeof item !== 'string' || item === 'extend' || !allowedAddonSet.has(item)) {
        throw new WebzyError('One or more selected add-ons are invalid or unavailable.', {
          code: 'ORDER_INVALID_ADDONS',
          statusCode: 400,
        });
      }
      if (!seenAddons.has(item)) {
        seenAddons.add(item);
        normalizedAddons.push(item as AddonId);
      }
    }

    const selectedValidityAddons = normalizedAddons.filter((id) => isValidityAddonId(id));
    if (selectedValidityAddons.length > 1) {
      throw new WebzyError('Only one link validity add-on can be selected at a time.', {
        code: 'ORDER_MULTIPLE_VALIDITY_ADDONS',
        statusCode: 400,
      });
    }

    // Server-computed pricing ONLY (ignores any price passed by browser - Section 10)
    const pricing = computeOrderPricingPaise({
      basePriceInr: theme.price.base,
      allowedAddons,
      selectedAddons: normalizedAddons,
      defaultValidityDays: baseValidityDays,
    });

    if (pricing.validAddonIds.includes('pin')) {
      if (typeof body.secretPin !== 'string' || !/^\d{4}$/.test(body.secretPin)) {
        throw new WebzyError('Please enter a 4-digit Secret PIN to enable PIN Lock.', {
          code: 'ORDER_INVALID_PIN',
          statusCode: 400,
        });
      }
      baseContentSnapshot.pinSalt = draft.id;
      baseContentSnapshot.secretPinHash = crypto
        .createHash('sha256')
        .update(`webzy-pin:${draft.id}:${body.secretPin}`)
        .digest('hex');
    }

    const contentHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(baseContentSnapshot))
      .digest('hex')
      .slice(0, 10);

    const rawCallerKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const idempotencyKey =
      rawCallerKey.length >= 8
        ? `ord_${session.user.id.slice(0, 8)}_${draft.id.slice(0, 8)}_${crypto
            .createHash('sha256')
            .update(`${session.user.id}:${draft.id}:${rawCallerKey.slice(0, 128)}`)
            .digest('hex')
            .slice(0, 24)}`
        : `ord_${draft.id}_${crypto
            .createHash('sha256')
            .update(`${session.user.id}:${pricing.validAddonIds.join(',')}:${contentHash}`)
            .digest('hex')
            .slice(0, 12)}`;

    // Run independent pre-order lookups in parallel (strictly scoped to user_id and draft_id)
    const [{ count: photoCount }, { data: existingOrder }] = await Promise.all([
      admin
        .from('assets')
        .select('id', { count: 'exact', head: true })
        .eq('draft_id', draft.id)
        .eq('status', 'ready')
        .is('deleted_at', null),
      admin
        .from('orders')
        .select('id, status, provider_order_id, amount_paise, provider')
        .eq('idempotency_key', idempotencyKey)
        .eq('user_id', session.user.id)
        .eq('draft_id', draft.id)
        .maybeSingle(),
    ]);

    if (
      existingOrder &&
      existingOrder.status !== 'failed' &&
      existingOrder.status !== 'cancelled'
    ) {
      const isComplete = existingOrder.status === 'published' || existingOrder.status === 'paid';
      const idempotentPayload: Record<string, unknown> = {
        orderId: existingOrder.id,
        providerOrderId: existingOrder.provider_order_id,
        amountPaise: existingOrder.amount_paise,
        provider: existingOrder.provider || 'mock',
        idempotent: true,
      };
      if (isComplete) {
        idempotentPayload.redirectUrl = `/success/${existingOrder.id}`;
      } else if (existingOrder.provider === 'razorpay') {
        idempotentPayload.razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
      } else {
        idempotentPayload.redirectUrl = `/mock-pay/${existingOrder.id}`;
      }
      return NextResponse.json(idempotentPayload);
    }

    const effectiveIdempotencyKey =
      existingOrder && (existingOrder.status === 'failed' || existingOrder.status === 'cancelled')
        ? `${idempotencyKey}_r${Date.now().toString(36)}`
        : idempotencyKey;

    const consentRecords = validateCheckoutConsent({
      ageOrParentConfirmed: Boolean(body.consent?.ageOrParentConfirmed),
      termsAndRefundAccepted: Boolean(body.consent?.termsAndRefundAccepted),
      photoPermissionConfirmed: Boolean(body.consent?.photoPermissionConfirmed),
      hasPhotos: (photoCount ?? 0) > 0,
    });

    // Claim anonymous draft sequentially BEFORE gateway order creation, and extend expires_at by >= +24h
    const nowMs = Date.now();
    const minExpiresMs = nowMs + 24 * 60 * 60 * 1000;
    const currentExpiresMs = draft.expires_at ? Date.parse(draft.expires_at) : NaN;
    const extendedExpiresAt =
      Number.isFinite(currentExpiresMs) && currentExpiresMs > minExpiresMs
        ? draft.expires_at
        : new Date(minExpiresMs).toISOString();

    if (!draft.user_id) {
      const claimedRes = await admin
        .from('drafts')
        .update({
          user_id: session.user.id,
          claimed_at: new Date(nowMs).toISOString(),
          expires_at: extendedExpiresAt,
        })
        .eq('id', draft.id)
        .is('user_id', null)
        .select('id')
        .maybeSingle();

      if (claimedRes.error || !claimedRes.data) {
        return NextResponse.json(
          { error: 'This draft belongs to another account.', code: 'DRAFT_OWNERSHIP_CONFLICT' },
          { status: 403 },
        );
      }
    } else if (extendedExpiresAt !== draft.expires_at) {
      await admin
        .from('drafts')
        .update({ expires_at: extendedExpiresAt })
        .eq('id', draft.id)
        .eq('user_id', session.user.id);
    }

    await admin
      .from('profiles')
      .update({
        full_name: cleanedProfile.fullName,
        phone: cleanedProfile.phone,
      })
      .eq('id', session.user.id);

    const statusStore = createSupabaseMockStatusStore(admin);
    const provider = resolvePaymentProviderInstance({ statusStore });
    const internalOrderId = crypto.randomUUID();

    // For mock provider, insert orders row BEFORE mock_gateway_orders to satisfy FK constraint
    let providerOrderId: string;
    if (provider.name === 'mock') {
      providerOrderId = `order_mock_${internalOrderId.replace(/-/g, '').slice(0, 14)}`;
    } else {
      const gwOrder = await provider.createOrder({
        internalOrderId,
        amountPaise: pricing.totalPaise,
        currency: 'INR',
        receipt: `rcpt_${internalOrderId.slice(0, 12)}`,
      });
      providerOrderId = gwOrder.providerOrderId;
    }

    const { error: orderErr } = await admin.from('orders').insert({
      id: internalOrderId,
      user_id: session.user.id,
      draft_id: draft.id,
      amount_paise: pricing.totalPaise,
      subtotal_paise: pricing.subtotalPaise,
      discount_paise: pricing.discountPaise,
      addons_json: pricing.validAddonIds,
      pricing_breakdown: pricing,
      currency: 'INR',
      status: 'payment_pending',
      provider: provider.name,
      provider_order_id: providerOrderId,
      content_snapshot: baseContentSnapshot,
      theme_version_id: draft.theme_version_id,
      fee_estimate_paise: pricing.feeEstimatePaise,
      is_test: cfg.isMockPaymentMode,
      idempotency_key: effectiveIdempotencyKey,
      buyer_name: cleanedProfile.fullName,
      buyer_email: session.user.email || session.profile?.email || '',
      buyer_phone: cleanedProfile.phone,
    });

    if (orderErr) {
      if (orderErr.code === '23505') {
        const { data: winner } = await admin
          .from('orders')
          .select('id, status, provider_order_id, amount_paise, provider')
          .eq('idempotency_key', effectiveIdempotencyKey)
          .eq('user_id', session.user.id)
          .maybeSingle();

        if (winner) {
          const winnerComplete = winner.status === 'published' || winner.status === 'paid';
          const winnerPayload: Record<string, unknown> = {
            orderId: winner.id,
            providerOrderId: winner.provider_order_id,
            amountPaise: winner.amount_paise,
            provider: winner.provider || 'mock',
            idempotent: true,
          };
          if (winnerComplete) {
            winnerPayload.redirectUrl = `/success/${winner.id}`;
          } else if (winner.provider === 'razorpay') {
            winnerPayload.razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
          } else {
            winnerPayload.redirectUrl = `/mock-pay/${winner.id}`;
          }
          return NextResponse.json(winnerPayload);
        }
      }
      logEvent('error', 'web.orders.insert_failed', { dbCode: orderErr.code || 'unknown' });
      throw new WebzyError('Failed to create order. Please retry.', {
        code: 'ORDER_INSERT_FAILED',
        statusCode: 500,
        retryable: true,
      });
    }

    if (provider.name === 'mock' && statusStore.saveOrder) {
      await statusStore.saveOrder({
        providerOrderId,
        internalOrderId,
        amountPaise: pricing.totalPaise,
      });
    }

    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      request.headers.get('x-real-ip') ||
      '';
    const userAgent = (request.headers.get('user-agent') || '').slice(0, 200);

    await admin.from('consent_log').insert(
      consentRecords.map((c) => ({
        user_id: session.user!.id,
        order_id: internalOrderId,
        policy: c.policy,
        version: c.version,
        ip,
        user_agent: userAgent,
      })),
    );

    logEvent('info', 'web.orders.created', {
      orderId: internalOrderId,
      amountPaise: pricing.totalPaise,
      provider: provider.name,
    });

    const orderPayload: Record<string, unknown> = {
      orderId: internalOrderId,
      providerOrderId,
      amountPaise: pricing.totalPaise,
      provider: provider.name,
    };
    if (provider.name === 'razorpay') {
      orderPayload.razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
    } else {
      orderPayload.redirectUrl = `/mock-pay/${internalOrderId}`;
    }
    return NextResponse.json(orderPayload, { status: 201 });
  } catch (err) {
    if (err instanceof WebzyError) {
      return NextResponse.json(
        { error: err.message, code: err.code, retryable: err.retryable },
        { status: err.statusCode },
      );
    }
    logEvent('error', 'web.orders.post_exception', {
      message: err instanceof Error ? err.message.slice(0, 120) : 'unknown',
    });
    return NextResponse.json(
      { error: 'Unable to start checkout right now. Please retry.', retryable: true },
      { status: 500 },
    );
  }
}
