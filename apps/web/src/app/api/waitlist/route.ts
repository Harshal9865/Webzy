import { NextResponse, type NextRequest } from 'next/server';
import { detectScamPatterns, getWebzyPublicConfig, logEvent } from '@webzy/core';
import { sendTransactionalEmail } from '../../../../../../infra/email/resend';
import { guardMutationRequest, verifyTurnstileIfConfigured } from '../../../../../../infra/security/requestGuard';
import { getCustomOrderCapacity } from '../../../../../../infra/supabase/capacity';
import { getSupabaseEnv } from '../../../../../../infra/supabase/env';
import { createSupabaseAdminClient } from '../../../../../../infra/supabase/server';

const VALID_CATEGORIES = new Set([
  'coaching',
  'medical',
  'ecommerce',
  'wedding_bespoke',
  'custom_business',
]);

export async function POST(request: NextRequest) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'business_waitlist',
      maxHits: 6,
      windowSeconds: 3600,
    });
    if (guard) return guard;

    if (!getSupabaseEnv().adminConfigured) {
      return NextResponse.json({ error: 'Database is not configured yet.' }, { status: 503 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      email?: string;
      phone?: string;
      category?: string;
      businessName?: string;
      city?: string;
      notes?: string;
      turnstileToken?: string;
    };

    const turnstileOk = await verifyTurnstileIfConfigured(request, body.turnstileToken);
    if (!turnstileOk) {
      return NextResponse.json(
        { error: 'Please complete the bot verification check and try again.' },
        { status: 400 },
      );
    }

    const name = (body.name || '').trim().slice(0, 100);
    const email = (body.email || '').trim().toLowerCase().slice(0, 120);
    const phone = (body.phone || '').trim().slice(0, 20);
    const category = typeof body.category === 'string' && VALID_CATEGORIES.has(body.category)
      ? body.category
      : 'custom_business';
    const businessName = (body.businessName || '').trim().slice(0, 120);
    const city = (body.city || '').trim().slice(0, 80);
    const notes = (body.notes || '').trim().slice(0, 1000);

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Please enter your name.' }, { status: 400 });
    }

    if (!email || !email.includes('@') || !email.includes('.')) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }

    const SCAM_PHRASE_RE =
      /\b(?:kyc\s*expired|pan\s*card\s*block|lottery\s*winner|claim\s*your\s*prize|instant\s*loan\s*approval|crypto\s*airdrop|send\s*otp|verify\s*bank\s*account)\b/i;
    const combinedText = `${name} ${businessName} ${city} ${notes}`;
    const scamCheck = detectScamPatterns(combinedText, { allowPhone: true });
    if (
      SCAM_PHRASE_RE.test(combinedText) ||
      scamCheck.violation === 'ifsc' ||
      scamCheck.violation === 'upi_or_email'
    ) {
      return NextResponse.json(
        {
          error:
            'Your request contains restricted promotional, UPI, or banking phrases. Please describe your requirement in plain text.',
        },
        { status: 400 },
      );
    }

    const admin = createSupabaseAdminClient();

    // Check for an active signup in same category (allow returning customers whose prior lead is archived/completed)
    const { data: existing } = await admin
      .from('business_waitlist')
      .select('id, status')
      .eq('email', email)
      .eq('category', category)
      .in('status', ['waitlisted', 'contacted', 'in_progress'])
      .maybeSingle();

    if (existing) {
      return NextResponse.json({
        ok: true,
        alreadyWaitlisted: true,
        message: 'You are already on the priority waitlist! We will notify you first upon launch.',
      });
    }

    const capacityCategory = category === 'wedding_bespoke' ? 'wedding' : 'studio';
    const capacity = await getCustomOrderCapacity(admin);
    const slot = capacity[capacityCategory];
    if (!slot.acceptingOrders) {
      return NextResponse.json(
        {
          error: slot.capacityMessage,
          code: 'CAPACITY_FULL',
          category: capacityCategory,
          capacity: slot,
        },
        { status: 429 },
      );
    }

    const { data: inserted, error: insertErr } = await admin
      .from('business_waitlist')
      .insert({
        name,
        email,
        phone,
        category,
        business_name: businessName,
        city,
        notes,
        status: 'waitlisted',
      })
      .select('id')
      .single();

    if (insertErr || !inserted) {
      logEvent('error', 'waitlist.insert_failed', {
        error: insertErr?.message?.slice(0, 120),
      });
      return NextResponse.json(
        { error: 'Could not save waitlist entry. Please retry.' },
        { status: 500 },
      );
    }

    // Get current active waitlist count to return accurate queue position
    const { count: totalWaitlisted } = await admin
      .from('business_waitlist')
      .select('id', { count: 'exact', head: true })
      .in('status', ['waitlisted', 'contacted', 'in_progress']);

    logEvent('info', 'waitlist.entry_added', {
      id: inserted.id,
      category,
      city,
    });

    // Notify founder/support if email is configured
    const cfg = getWebzyPublicConfig();
    const notifyTo =
      process.env.SEED_ADMIN_EMAIL?.trim() ||
      process.env.SUPPORT_EMAIL?.trim() ||
      cfg.business.supportEmail;
    sendTransactionalEmail({
      to: notifyTo,
      subject: `[Webzy Studio Waitlist] New Lead: ${businessName || name} (${category})`,
      text: `New Studio Waitlist Lead:\n\nName: ${name}\nBusiness: ${businessName || 'N/A'}\nCategory: ${category}\nEmail: ${email}\nPhone: ${phone || 'N/A'}\nCity: ${city || 'N/A'}\nNotes: ${notes || 'None'}\n\nQueue Position: #${totalWaitlisted ?? 1}`,
      idempotencyKey: `waitlist_${inserted.id}`,
    }).catch(() => { });

    return NextResponse.json({
      ok: true,
      queuePosition: totalWaitlisted ?? 1,
      message: 'You have joined the priority waitlist for Webzy Studio!',
    });
  } catch (err) {
    logEvent('error', 'waitlist.post_error', {
      message: err instanceof Error ? err.message.slice(0, 120) : 'unknown',
    });
    return NextResponse.json({ error: 'Server error. Please retry.' }, { status: 500 });
  }
}
