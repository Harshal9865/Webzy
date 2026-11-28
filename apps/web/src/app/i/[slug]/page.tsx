import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import React, { cache } from 'react';
import { detectScamPatterns, getWebzyPublicConfig } from '@webzy/core';
import {
  getWeddingMockByTemplateId,
  isWeddingTemplateId,
  MOCK_CHRISTIAN_IVORY_WEDDING,
  MOCK_EMERALD_WEDDING,
  MOCK_ROSE_IVORY_WEDDING,
  MOCK_ROYAL_BLUE_WEDDING,
  MOCK_ROYAL_RED_WEDDING,
  MOCK_TEMPLE_GOLD_WEDDING,
  parseWeddingLanguage,
  WEDDING_MOCKS_BY_SLUG,
  type WeddingInvitation,
} from '@webzy/themes';
import { verifyPinUnlockCookie } from '../../../../../../infra/security/requestGuard';
import { getSupabaseEnv } from '../../../../../../infra/supabase/env';
import { createSupabaseAdminClient } from '../../../../../../infra/supabase/server';
import { PinGateClient } from '../../../components/receiver/PinGateClient';
import { ReceiverClient } from '../../../components/receiver/ReceiverClient';
import { PublicWeddingView } from '../../../components/weddings/PublicWeddingView';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ to?: string; lang?: string }>;
}

const CONTROL_AND_BIDI_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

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
  const normalized = slug.toLowerCase();
  return (
    EXTRA_DEMO_SLUGS.has(normalized) ||
    normalized in WEDDING_MOCKS_BY_SLUG ||
    isWeddingTemplateId(normalized)
  );
}

function parseGuestName(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(CONTROL_AND_BIDI_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned || null;
}

function resolveWeddingBySlug(slug: string): WeddingInvitation {
  const normalized = slug.toLowerCase();
  if (normalized in WEDDING_MOCKS_BY_SLUG) {
    return { ...WEDDING_MOCKS_BY_SLUG[normalized], slug };
  }
  if (isWeddingTemplateId(normalized)) {
    return { ...getWeddingMockByTemplateId(normalized), slug };
  }
  if (normalized.includes('christian') || normalized.includes('chapel') || normalized.includes('grace')) {
    return { ...MOCK_CHRISTIAN_IVORY_WEDDING, slug };
  }
  if (normalized.includes('blue') || normalized.includes('jodhpur') || normalized.includes('neela')) {
    return { ...MOCK_ROYAL_BLUE_WEDDING, slug };
  }
  if (normalized.includes('temple') || normalized.includes('kashi') || normalized.includes('swarna')) {
    return { ...MOCK_TEMPLE_GOLD_WEDDING, slug };
  }
  if (normalized.includes('rose') || normalized.includes('gulab') || normalized.includes('ivory')) {
    return { ...MOCK_ROSE_IVORY_WEDDING, slug };
  }
  if (normalized.includes('red') || normalized.includes('royal') || normalized.includes('sindoor')) {
    return { ...MOCK_ROYAL_RED_WEDDING, slug };
  }
  return { ...MOCK_EMERALD_WEDDING, slug };
}

type ResolvedWeddingResult =
  | {
      status: 'ok';
      wedding: WeddingInvitation;
      isDemo: boolean;
      isPinProtected: boolean;
      serverNowMs: number;
    }
  | { status: 'scheduled'; revealAtIso: string; serverNowMs: number }
  | { status: 'pin_locked'; serverNowMs: number }
  | { status: 'unavailable' | 'hidden' | 'expired'; serverNowMs: number };

const resolveLiveOrDemoWeddingBySlug = cache(async function resolveLiveOrDemoWeddingBySlugImpl(
  slug: string,
): Promise<ResolvedWeddingResult> {
  const serverNowMs = Date.now();

  if (isDemoWeddingSlug(slug)) {
    return {
      status: 'ok',
      wedding: resolveWeddingBySlug(slug),
      isDemo: true,
      isPinProtected: false,
      serverNowMs,
    };
  }

  if (!/^[A-Za-z0-9_-]{3,64}$/.test(slug) || !getSupabaseEnv().adminConfigured) {
    return { status: 'unavailable', serverNowMs };
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data: site, error: siteErr } = await admin
      .from('sites')
      .select(
        'id, slug, content_json, status, hidden, reveal_at, expires_at, is_lifetime, deleted_at, theme_versions(theme_id)',
      )
      .eq('slug', slug)
      .maybeSingle();

    if (siteErr || !site || site.deleted_at || site.status === 'removed') {
      return { status: 'unavailable', serverNowMs };
    }

    if (site.hidden || site.status === 'hidden') {
      return { status: 'hidden', serverNowMs };
    }

    const isExpired =
      site.status === 'expired' ||
      (!site.is_lifetime &&
        Boolean(site.expires_at) &&
        Date.parse(String(site.expires_at)) <= serverNowMs);
    if (isExpired) {
      return { status: 'expired', serverNowMs };
    }

    if (
      site.status === 'scheduled' &&
      site.reveal_at &&
      Date.parse(String(site.reveal_at)) > serverNowMs
    ) {
      return {
        status: 'scheduled',
        revealAtIso: String(site.reveal_at),
        serverNowMs,
      };
    }

    if (site.status !== 'live' && site.status !== 'scheduled') {
      return { status: 'unavailable', serverNowMs };
    }

    const rawContent = (site.content_json as Record<string, unknown> | null) || {};
    const secretPinHash =
      typeof rawContent.secretPinHash === 'string' && rawContent.secretPinHash.length >= 32
        ? rawContent.secretPinHash
        : null;

    if (secretPinHash) {
      const cookieStore = await cookies();
      const unlockCookie = cookieStore.get(`webzy_unlock_${slug}`)?.value;
      if (
        !verifyPinUnlockCookie({
          token: unlockCookie,
          slug,
          expectedHash: secretPinHash,
          nowMs: serverNowMs,
        })
      ) {
        return { status: 'pin_locked', serverNowMs };
      }
    }

    const themeRel = site.theme_versions as
      | { theme_id?: string }
      | Array<{ theme_id?: string }>
      | null;
    const themeId = Array.isArray(themeRel) ? themeRel[0]?.theme_id : themeRel?.theme_id;
    const hasWeddingData = Boolean(
      rawContent.weddingData && typeof rawContent.weddingData === 'object',
    );
    if (!hasWeddingData && !isWeddingTemplateId(themeId)) {
      return { status: 'unavailable', serverNowMs };
    }

    const savedWedding = hasWeddingData
      ? (rawContent.weddingData as Partial<WeddingInvitation>)
      : {};
    const fallback = getWeddingMockByTemplateId(themeId || savedWedding.templateId || '');

    const { data: assets } = await admin
      .from('assets')
      .select('id, storage_key')
      .eq('site_id', site.id)
      .eq('status', 'ready')
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(6);

    const signedPhotos: string[] = [];
    const storageKeys = (assets || [])
      .map((asset) => asset.storage_key)
      .filter((key): key is string => Boolean(key));

    if (storageKeys.length > 0) {
      const { data: signedList } = await admin.storage
        .from('webzy-media')
        .createSignedUrls(storageKeys, 900);

      const urlByKey = new Map<string, string>();
      for (const item of signedList || []) {
        if (item.path && item.signedUrl) {
          urlByKey.set(item.path, item.signedUrl);
        }
      }

      for (const key of storageKeys) {
        const signedUrl = urlByKey.get(key);
        if (signedUrl) {
          signedPhotos.push(signedUrl);
        }
      }
    }

    return {
      status: 'ok',
      isDemo: false,
      isPinProtected: Boolean(secretPinHash),
      serverNowMs,
      wedding: {
        ...fallback,
        ...savedWedding,
        slug,
        templateId: isWeddingTemplateId(themeId)
          ? themeId
          : isWeddingTemplateId(savedWedding.templateId)
            ? savedWedding.templateId
            : fallback.templateId,
        gallery:
          signedPhotos.length > 0
            ? signedPhotos
            : Array.isArray(savedWedding.gallery)
              ? savedWedding.gallery
              : fallback.gallery,
      },
    };
  } catch {
    return { status: 'unavailable', serverNowMs };
  }
});

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { to } = await searchParams;
  const resolved = await resolveLiveOrDemoWeddingBySlug(slug);
  const cfg = getWebzyPublicConfig();
  const ogImageUrl = `${cfg.webUrl.replace(/\/+$/, '')}/opengraph-image`;

  if (
    resolved.status === 'scheduled' ||
    resolved.status === 'pin_locked' ||
    (resolved.status === 'ok' && resolved.isPinProtected)
  ) {
    return {
      title: 'A special Wedding Invitation is waiting for you · Webzy',
      description: 'Someone sent you a private wedding invitation on Webzy. Tap to open.',
      robots: { index: false, follow: false },
      openGraph: {
        title: 'A special Wedding Invitation is waiting for you',
        description: 'Tap to open your private wedding invitation.',
        type: 'website',
        images: [
          {
            url: ogImageUrl,
            width: 1200,
            height: 630,
            alt: 'Webzy Wedding Invitation',
          },
        ],
      },
      twitter: {
        card: 'summary_large_image',
        title: 'A special Wedding Invitation is waiting for you',
        description: 'Tap to open your private wedding invitation.',
        images: [ogImageUrl],
      },
    };
  }

  if (resolved.status !== 'ok') {
    return {
      title: 'Invitation Unavailable · Webzy',
      description: 'This invitation link is currently unavailable or has completed its hosting period.',
      robots: { index: false, follow: false },
    };
  }

  const wedding = resolved.wedding;
  const decodedGuest = parseGuestName(to);
  const safeOgGuest =
    decodedGuest && detectScamPatterns(decodedGuest).allowed ? decodedGuest : null;
  const guestLabel = safeOgGuest ? `For ${safeOgGuest} · ` : '';

  const title = `${guestLabel}${wedding.brideName} & ${wedding.groomName} — Wedding Invitation`;
  const desc = wedding.personalMessage;

  return {
    title,
    description: desc,
    robots: {
      index: false,
      follow: false,
    },
    openGraph: {
      title,
      description: desc,
      type: 'website',
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: desc,
      images: [ogImageUrl],
    },
  };
}

export default async function PublicWeddingInvitationPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { to, lang } = await searchParams;

  const guestName = parseGuestName(to);

  const initialLang = parseWeddingLanguage(lang) ?? undefined;
  const resolved = await resolveLiveOrDemoWeddingBySlug(slug);

  if (resolved.status === 'scheduled') {
    return (
      <ReceiverClient
        slug={slug}
        state="scheduled"
        revealAtIso={resolved.revealAtIso}
        serverNowMs={resolved.serverNowMs}
      />
    );
  }

  if (resolved.status === 'pin_locked') {
    return <PinGateClient slug={slug} />;
  }

  if (resolved.status !== 'ok') {
    const headline =
      resolved.status === 'expired'
        ? 'This Wedding Invitation Has Completed Its Hosting Period'
        : resolved.status === 'hidden'
          ? 'This Invitation Is Currently Paused'
          : 'This Invitation Link Is Unavailable';
    const subtext =
      resolved.status === 'expired'
        ? 'The hosting window for this celebration link has ended. If you are the host, sign in to My Orders to renew or upgrade to Lifetime Hosting.'
        : 'The host has paused or removed this invitation link. Please contact the host family if you believe this is a mistake.';

    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#FAF6F0] px-4 py-16 text-center text-[#1A1614]">
        <div className="w-full max-w-md rounded-3xl border border-[#E7DDD0] bg-white p-8 shadow-sm">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#9A3412]">
            Webzy Digital Invitations
          </p>
          <h1 className="mt-3 font-heading text-2xl font-bold leading-snug text-[#1A1614]">
            {headline}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#57493E]">{subtext}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/weddings"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1614] px-5 text-xs font-bold text-white transition hover:opacity-90"
            >
              Explore Wedding Suites
            </Link>
            <Link
              href="/orders"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#D8CBB8] bg-white px-5 text-xs font-bold text-[#1A1614] transition hover:bg-[#FAF6F0]"
            >
              Host Login
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <PublicWeddingView
      initialData={resolved.wedding}
      slug={slug}
      guestName={guestName}
      initialLang={initialLang}
      trackOpenedSlug={resolved.isDemo ? undefined : slug}
    />
  );
}
