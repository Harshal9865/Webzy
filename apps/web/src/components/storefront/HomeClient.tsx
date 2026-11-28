'use client';

import Link from 'next/link';
import React, { useMemo, useState } from 'react';
import {
  getSiteCopy,
  getStorefrontCopy,
  pickLocalizedText,
  toCoreLanguageCode,
} from '@webzy/core';
import { ThemeManifest, ThemeRenderer } from '@webzy/themes';
import { useLanguage } from '../shell/LanguageProvider';
import { AdaptivePreviewStage } from '../shell/AdaptivePreviewStage';
import { ThemeCard } from './ThemeCard';

interface HomeClientProps {
  themes: ThemeManifest[];
}

const HERO_COPY_BY_LANG = {
  en: {
    headline: 'Custom gift websites & digital invites.',
    sub: 'Personalize in 2 mins. Share one WhatsApp link.',
    browseAll: (minPrice: number) => `Browse all · ₹${minPrice}+`,
    weddingsBtn: 'Weddings · ₹499',
    liveDemoHeading: 'Tap to test a live website',
    liveDemoSub: 'See what your receiver opens — zero app or login.',
  },
  hinglish: {
    headline: 'Custom gift websites & digital invites.',
    sub: '2 min mein customize karo. WhatsApp par link bhejo.',
    browseAll: (minPrice: number) => `Sab themes · ₹${minPrice}+`,
    weddingsBtn: 'Weddings · ₹499',
    liveDemoHeading: 'Live website tap karke dekhein',
    liveDemoSub: 'Receiver bina kisi app ya login ke turant kholta hai.',
  },
  hi: {
    headline: 'कस्टम गिफ्ट वेबसाइट और डिजिटल निमंत्रण।',
    sub: '2 मिनट में सजाएँ। एक WhatsApp लिंक भेजें।',
    browseAll: (minPrice: number) => `सभी थीम · ₹${minPrice}+`,
    weddingsBtn: 'विवाह · ₹499',
    liveDemoHeading: 'लाइव वेबसाइट टैप करके देखें',
    liveDemoSub: 'बिना किसी ऐप या लॉगिन के सीधे फ़ोन पर खुलती है।',
  },
} as const;

const DIRECT_HERO_ART: Record<string, string> = {
  'wedding-emerald-01': '/templates/wedding-emerald-01/art/jharokha-scene-wide.jpg',
  'birthday-confetti-01': '/templates/occasions/birthday-confetti/cover.jpg',
  'will-you-01': '/templates/occasions/will-you/velvet-envelope-art.jpg',
  'maan-jao-01': '/templates/occasions/maan-jao/warm-rain-chai-art.jpg',
  'birthday-ashirwad-01': '/templates/occasions/birthday-ashirwad/courtyard-diya-art.jpg',
  'travel-voyage-01': '/templates/travel/jaipur-slices.jpg',
  'cafe-artisan-01': '/templates/cafe/maison-rouge.jpg',
  'our-timeline-01': '/templates/occasions/our-timeline/scene.jpg',
  'creative-voxel-01': '/templates/creative/creatie-hills.jpg',
};

const HERO_DEMO_IDS = [
  { id: 'birthday-confetti-01', shortLabel: 'Birthday' },
  { id: 'will-you-01', shortLabel: 'Love Note' },
  { id: 'travel-voyage-01', shortLabel: 'Travel Ink' },
  { id: 'wedding-emerald-01', shortLabel: 'Royal Vivah' },
] as const;

const FEATURED_HOME_IDS = [
  'birthday-confetti-01',
  'will-you-01',
  'birthday-ashirwad-01',
  'our-timeline-01',
  'travel-voyage-01',
  'cafe-artisan-01',
  'creative-voxel-01',
  'make-them-smile-01',
] as const;

type HomeFilterId = 'featured' | 'birthday' | 'love' | 'business' | 'travel' | 'portfolio';

const HOME_FILTER_TABS: ReadonlyArray<{ id: HomeFilterId; label: string }> = [
  { id: 'featured', label: 'Popular' },
  { id: 'birthday', label: 'Birthdays' },
  { id: 'love', label: 'Love & Care' },
  { id: 'travel', label: 'Travel' },
  { id: 'business', label: 'Cafés & Shops' },
  { id: 'portfolio', label: 'Portfolios' },
];

export function HomeClient({ themes }: HomeClientProps) {
  const { language } = useLanguage();
  const copy = getStorefrontCopy(language);
  const site = getSiteCopy(language);
  const coreLang = toCoreLanguageCode(language);
  const heroCopy = HERO_COPY_BY_LANG[coreLang] ?? HERO_COPY_BY_LANG.en;

  const heroCandidates = useMemo<Array<{ theme: ThemeManifest; shortLabel: string }>>(() => {
    const resolved: Array<{ theme: ThemeManifest; shortLabel: string }> = [];
    for (const entry of HERO_DEMO_IDS) {
      const found = themes.find((t) => t.id === entry.id);
      if (found) {
        resolved.push({ theme: found, shortLabel: entry.shortLabel });
      }
    }
    if (resolved.length > 0) return resolved;
    return themes.slice(0, 1).map((theme) => ({ theme, shortLabel: theme.name.en }));
  }, [themes]);

  const [heroThemeId, setHeroThemeId] = useState<string>(
    () => heroCandidates[0]?.theme.id ?? themes[0]?.id ?? '',
  );
  const [activeCategory, setActiveCategory] = useState<HomeFilterId>('featured');

  const sampleTheme = useMemo(
    () =>
      heroCandidates.find((entry) => entry.theme.id === heroThemeId)?.theme ??
      heroCandidates[0]?.theme ??
      themes[0],
    [heroCandidates, heroThemeId, themes],
  );

  const nonWeddingThemes = useMemo(
    () => themes.filter((t) => t.occasion !== 'wedding'),
    [themes],
  );

  const lowestReadyMadePrice = useMemo(() => {
    const prices = nonWeddingThemes.map((t) => t.price.base);
    return prices.length > 0 ? Math.min(...prices) : 49;
  }, [nonWeddingThemes]);

  const visibleThemes = useMemo(() => {
    if (activeCategory === 'featured') {
      const byId = new Map(nonWeddingThemes.map((t) => [t.id, t]));
      const picked: ThemeManifest[] = [];
      for (const id of FEATURED_HOME_IDS) {
        const item = byId.get(id);
        if (item) picked.push(item);
      }
      if (picked.length < 8) {
        for (const item of nonWeddingThemes) {
          if (!picked.some((p) => p.id === item.id)) {
            picked.push(item);
            if (picked.length >= 8) break;
          }
        }
      }
      return picked;
    }

    if (activeCategory === 'love') {
      return nonWeddingThemes.filter(
        (t) => t.occasion === 'love' || t.occasion === 'anniversary' || t.occasion === 'family',
      );
    }

    return nonWeddingThemes.filter((t) => t.occasion === activeCategory);
  }, [nonWeddingThemes, activeCategory]);

  const availableTabs = useMemo(
    () =>
      HOME_FILTER_TABS.filter((tab) => {
        if (tab.id === 'featured') return true;
        if (tab.id === 'love') {
          return nonWeddingThemes.some(
            (t) => t.occasion === 'love' || t.occasion === 'anniversary' || t.occasion === 'family',
          );
        }
        return nonWeddingThemes.some((t) => t.occasion === tab.id);
      }),
    [nonWeddingThemes],
  );

  const mobileShowcaseCards = useMemo(() => {
    const preferredOrder = [
      'will-you-01',
      'birthday-confetti-01',
      'maan-jao-01',
      'wedding-emerald-01',
      'travel-voyage-01',
      'cafe-artisan-01',
      'birthday-ashirwad-01',
    ];
    const byId = new Map(themes.map((t) => [t.id, t]));
    const cards: Array<{
      id: string;
      href: string;
      title: string;
      tag: string;
      price: number;
      art: string;
    }> = [];

    for (const id of preferredOrder) {
      const t = byId.get(id);
      if (!t) continue;
      cards.push({
        id: t.id,
        href: t.occasion === 'wedding' ? '/weddings' : `/themes/${t.id}`,
        title: t.occasion === 'wedding' ? 'Royal Wedding Suites' : pickLocalizedText(t.name, language),
        tag: t.occasion === 'wedding' ? '6 Suites' : t.occasion,
        price: t.price.base,
        art: DIRECT_HERO_ART[t.id] || '/templates/occasions/birthday-confetti/cover.jpg',
      });
      if (cards.length >= 6) break;
    }
    return cards;
  }, [themes, language]);

  const sampleDemoHref = sampleTheme
    ? sampleTheme.occasion === 'wedding'
      ? `/weddings/${sampleTheme.id}`
      : `/themes/${sampleTheme.id}`
    : '/themes';

  const sampleCreateHref = sampleTheme
    ? sampleTheme.occasion === 'wedding'
      ? `/weddings/${sampleTheme.id}/customize`
      : `/create/${sampleTheme.id}`
    : '/themes';

  return (
    <div className="bg-white text-webzy-ink">
      {/* 1. Straightforward Hero: Direct Visual Products Above the Fold on Mobile, Split Live Stage on Desktop */}
      <section className="relative overflow-hidden border-b border-webzy-ink/[0.06] bg-gradient-to-b from-[#FFF8FA] via-[#FEFDFB] to-white">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-6 px-4 pb-6 pt-4 sm:px-6 sm:pb-10 sm:pt-8 lg:grid-cols-12 lg:gap-12 lg:py-14">
          {/* Left / Top: Crisp, Instant Value Proposition */}
          <div className="text-left lg:col-span-6">
            <h1 className="font-heading text-[26px] font-bold leading-[1.12] tracking-tight text-webzy-ink sm:text-4xl lg:text-[52px]">
              {heroCopy.headline}
            </h1>

            <p className="mt-2 max-w-md text-[13.5px] leading-snug text-webzy-ink/65 sm:mt-3.5 sm:text-base lg:text-lg">
              {heroCopy.sub}
            </p>

            {/* Mobile-Only Direct Product Strip — Visible Immediately Above the Fold */}
            <div className="-mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1.5 scrollbar-none lg:hidden">
              {mobileShowcaseCards.map((card, idx) => (
                <Link
                  key={card.id}
                  href={card.href}
                  className="group relative w-[168px] shrink-0 snap-start overflow-hidden rounded-2xl border border-webzy-ink/[0.09] bg-white shadow-2xs transition active:scale-[0.98]"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={card.art}
                      alt={card.title}
                      loading={idx < 3 ? 'eager' : 'lazy'}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute right-2 top-2 rounded-full bg-white/95 px-2 py-0.5 font-tabular text-[11px] font-extrabold text-webzy-ink shadow-xs">
                      ₹{card.price}
                    </span>
                  </div>
                  <div className="px-2.5 py-2">
                    <p className="truncate font-heading text-xs font-bold text-webzy-ink">
                      {card.title}
                    </p>
                    <p className="mt-0.5 text-[10.5px] font-semibold capitalize text-webzy-primary">
                      {card.tag} · Customize →
                    </p>
                  </div>
                </Link>
              ))}
            </div>

            {/* Compact Single-Row Action Bar (Never Stacks on Mobile) */}
            <div className="mt-4 flex items-center gap-2 sm:mt-6 sm:gap-3">
              <Link
                href="/themes"
                className="btn-spring inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-webzy-primary px-4 text-xs font-bold text-white shadow-btn-primary transition hover:opacity-95 sm:min-h-[48px] sm:flex-initial sm:px-7 sm:text-sm"
              >
                {heroCopy.browseAll(lowestReadyMadePrice)}
              </Link>
              <Link
                href="/weddings"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full border border-webzy-ink/15 bg-white px-4 text-xs font-bold text-webzy-ink transition hover:border-webzy-primary/40 hover:text-webzy-primary sm:min-h-[48px] sm:px-5 sm:text-sm"
              >
                {heroCopy.weddingsBtn}
              </Link>
            </div>
          </div>

          {/* Desktop-Only Side-by-Side Live Interactive Preview */}
          <div className="hidden flex-col items-center lg:col-span-6 lg:flex">
            {heroCandidates.length > 1 ? (
              <div
                role="tablist"
                aria-label="Switch live sample"
                className="mb-3 flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-full border border-webzy-ink/[0.08] bg-white p-1 shadow-2xs scrollbar-none"
              >
                {heroCandidates.map((entry) => {
                  const active = sampleTheme?.id === entry.theme.id;
                  return (
                    <button
                      key={entry.theme.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setHeroThemeId(entry.theme.id)}
                      className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-webzy-ink text-white'
                          : 'text-webzy-ink/65 hover:text-webzy-ink'
                      }`}
                    >
                      {entry.shortLabel}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {sampleTheme ? (
              <div className="w-full max-w-[440px]">
                <AdaptivePreviewStage
                  title={pickLocalizedText(sampleTheme.name, language)}
                  caption={copy.hero.sampleLabel}
                  accentColor={sampleTheme.palette.primary || '#E11D63'}
                  externalFullScreenHref={sampleDemoHref}
                  mobileHeightClassName="h-[380px] sm:h-[430px]"
                  fullscreenChildren={
                    <ThemeRenderer
                      key={`hero-fs-${sampleTheme.id}-${language}`}
                      manifest={sampleTheme}
                      language={language}
                      watermarked
                    />
                  }
                >
                  <ThemeRenderer
                    key={`hero-inline-${sampleTheme.id}-${language}`}
                    manifest={sampleTheme}
                    language={language}
                    watermarked
                  />
                </AdaptivePreviewStage>

                <div className="mt-3 flex items-center justify-center gap-4 text-xs font-semibold">
                  <Link href={sampleDemoHref} className="text-webzy-ink/65 hover:text-webzy-primary">
                    Open full preview
                  </Link>
                  <span className="text-webzy-ink/20" aria-hidden="true">·</span>
                  <Link href={sampleCreateHref} className="text-webzy-primary hover:underline">
                    Personalize this →
                  </Link>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* 2. Unified Product Showcase (Filterable Occasion Grid) */}
      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-14">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="font-heading text-xl font-bold tracking-tight text-webzy-ink sm:text-3xl">
              {site.home.chooseCelebrationTitle}
            </h2>
          </div>
          <Link
            href="/themes"
            className="inline-flex min-h-[36px] shrink-0 items-center text-xs font-bold text-webzy-primary hover:underline sm:text-sm"
          >
            See all →
          </Link>
        </div>

        {/* Clean Category Filter Pills */}
        <div className="-mx-4 mt-3.5 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-4 pb-1 scrollbar-none sm:mx-0 sm:mt-5 sm:gap-2 sm:px-0">
          {availableTabs.map((tab) => {
            const active = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveCategory(tab.id)}
                className={`inline-flex min-h-[36px] shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition sm:min-h-[38px] sm:px-4 ${
                  active
                    ? 'bg-webzy-ink text-white'
                    : 'border border-webzy-ink/10 bg-[#FAF8F5] text-webzy-ink/75 hover:border-webzy-ink/25 hover:text-webzy-ink'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:mt-6 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          {visibleThemes.map((theme, idx) => (
            <ThemeCard key={theme.id} theme={theme} priority={idx < 4} />
          ))}
        </div>
      </section>

      {/* Mobile-Only Interactive Demo Stage (Cleanly Below Product Cards) */}
      {sampleTheme ? (
        <section className="border-t border-webzy-ink/[0.06] bg-[#FFFDFB] px-4 py-9 lg:hidden">
          <div className="mx-auto max-w-md">
            <h2 className="text-center font-heading text-xl font-bold text-webzy-ink">
              {heroCopy.liveDemoHeading}
            </h2>
            <p className="mt-1 text-center text-xs text-webzy-ink/60">
              {heroCopy.liveDemoSub}
            </p>

            {heroCandidates.length > 1 ? (
              <div
                role="tablist"
                aria-label="Switch mobile live sample"
                className="mx-auto mt-4 flex w-fit max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-full border border-webzy-ink/[0.08] bg-white p-1 shadow-2xs scrollbar-none"
              >
                {heroCandidates.map((entry) => {
                  const active = sampleTheme.id === entry.theme.id;
                  return (
                    <button
                      key={`mob-${entry.theme.id}`}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setHeroThemeId(entry.theme.id)}
                      className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-full px-3 text-xs font-semibold transition ${
                        active
                          ? 'bg-webzy-ink text-white'
                          : 'text-webzy-ink/65 hover:text-webzy-ink'
                      }`}
                    >
                      {entry.shortLabel}
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div className="mt-3">
              <AdaptivePreviewStage
                title={pickLocalizedText(sampleTheme.name, language)}
                caption={copy.hero.sampleLabel}
                accentColor={sampleTheme.palette.primary || '#E11D63'}
                externalFullScreenHref={sampleDemoHref}
                mobileHeightClassName="h-[370px]"
                fullscreenChildren={
                  <ThemeRenderer
                    key={`mob-fs-${sampleTheme.id}-${language}`}
                    manifest={sampleTheme}
                    language={language}
                    watermarked
                  />
                }
              >
                <ThemeRenderer
                  key={`mob-inline-${sampleTheme.id}-${language}`}
                  manifest={sampleTheme}
                  language={language}
                  watermarked
                />
              </AdaptivePreviewStage>

              <div className="mt-3 flex items-center justify-center gap-4 text-xs font-semibold">
                <Link href={sampleDemoHref} className="text-webzy-ink/65 hover:text-webzy-primary">
                  Open full preview
                </Link>
                <span className="text-webzy-ink/20" aria-hidden="true">·</span>
                <Link href={sampleCreateHref} className="text-webzy-primary hover:underline">
                  Personalize this →
                </Link>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* 3. Minimal Editorial "How It Works" */}
      <section
        id="how-it-works"
        className="scroll-mt-20 border-y border-webzy-ink/[0.06] bg-[#FAF8F5]"
      >
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
          <div className="max-w-xl">
            <h2 className="font-heading text-2xl font-bold tracking-tight text-webzy-ink sm:text-3xl">
              {copy.stepsTitle}
            </h2>
            <p className="mt-1.5 text-sm text-webzy-ink/65">
              Personalize on your phone, preview live for free, and share over WhatsApp.
            </p>
          </div>

          <ol className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3 md:gap-8">
            {copy.steps.slice(0, 3).map((item, idx) => (
              <li
                key={item.step}
                className="flex flex-col border-t border-webzy-ink/12 pt-4"
              >
                <span className="font-mono text-xs font-bold text-webzy-primary">
                  0{idx + 1}
                </span>
                <h3 className="mt-2 font-heading text-lg font-bold text-webzy-ink">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-webzy-ink/65">
                  {item.detail}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 4. Two Focused Pathways: Royal Weddings & Custom Made Studio */}
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Royal Weddings Card */}
          <Link
            href="/weddings"
            className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#C9A243]/35 bg-[#FBF7EE] p-6 transition hover:-translate-y-0.5 hover:shadow-md sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#8C6B22]">
                  {site.home.hubs.weddings.tag} · ₹499
                </p>
                <h2 className="mt-2 font-heading text-2xl font-bold text-[#1F1419]">
                  {site.home.hubs.weddings.title}
                </h2>
                <p className="mt-2 max-w-sm text-sm leading-relaxed text-[#4A383E]">
                  6 royal Indian wedding suites with opening palace doors, 9 scripts, and unlimited family-named links.
                </p>
              </div>
              <div className="hidden h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-[#C9A243]/30 sm:block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/templates/wedding-emerald-01/art/jharokha-scene-wide.jpg"
                  alt="Royal Wedding Invitation Suite"
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              </div>
            </div>
            <span className="mt-6 inline-flex items-center text-sm font-bold text-[#6B0F1E] group-hover:underline">
              Explore wedding suites →
            </span>
          </Link>

          {/* Custom Made Studio Card */}
          <Link
            href="/studio"
            className="group relative flex flex-col justify-between overflow-hidden rounded-3xl bg-[#1A1614] p-6 text-white transition hover:-translate-y-0.5 hover:shadow-md sm:p-8"
          >
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#E4C285]">
                CUSTOM MADE · FROM ₹1,499
              </p>
              <h2 className="mt-2 font-heading text-2xl font-bold text-white">
                {site.home.studioStripTitle}
              </h2>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-white/70">
                {site.home.studioStripBody}
              </p>
            </div>
            <span className="mt-6 inline-flex items-center text-sm font-bold text-[#F5E0A3] group-hover:underline">
              {site.home.studioStripCta} →
            </span>
          </Link>
        </div>
      </section>

      {/* 5. Clean Minimal FAQ */}
      <section
        id="faq"
        className="scroll-mt-20 border-t border-webzy-ink/[0.06] bg-[#FCFAF7]"
      >
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-heading text-2xl font-bold text-webzy-ink sm:text-3xl">
              {copy.faqTitle}
            </h2>
            <Link
              href="/pricing"
              className="text-xs font-semibold text-webzy-primary hover:underline sm:text-sm"
            >
              See all prices →
            </Link>
          </div>

          <div className="mt-6 divide-y divide-webzy-ink/10 border-y border-webzy-ink/10">
            {copy.faqs.map((faq) => (
              <details key={faq.q} className="group py-4">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-webzy-ink sm:text-base">
                  <span>{faq.q}</span>
                  <span className="text-lg font-light text-webzy-primary transition-transform duration-200 group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="pb-1 pt-2 text-sm leading-relaxed text-webzy-ink/65">
                  {faq.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
