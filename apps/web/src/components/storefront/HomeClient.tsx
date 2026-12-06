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
    headline: 'Mini websites for gifts, shops, portfolios & weddings.',
    sub: (minPrice: number) => `For life’s little moments · Ready in 2 mins · From ₹${minPrice}`,
    catalogTitle: 'Pick a theme',
    catalogSubtitle: 'Gifts, mini shop sites, instant portfolios & weddings — live in 2 mins.',
    desktopPrimary: 'Explore themes',
    desktopSecondary: 'Wedding Suites →',
    browseAll: 'Browse all themes →',
    browseWeddings: 'Explore all wedding suites →',
  },
  hinglish: {
    headline: 'Gifts, shops, portfolios aur weddings ke liye mini websites.',
    sub: (minPrice: number) => `Zindagi ke har chhote pal ke liye · 2 min mein · ₹${minPrice} se`,
    catalogTitle: 'Apni theme chuno',
    catalogSubtitle: 'Gifts, dukaan, portfolio ya shaadi — 2 minute mein WhatsApp par share karein.',
    desktopPrimary: 'Explore themes',
    desktopSecondary: 'Wedding Suites →',
    browseAll: 'Sabhi themes dekhein →',
    browseWeddings: 'Sabhi wedding suites dekhein →',
  },
  hi: {
    headline: 'गिफ्ट, दुकान, पोर्टफोलियो और शादी की झटपट मिनी वेबसाइट।',
    sub: (minPrice: number) => `ज़िंदगी के हर खास पल के लिए · 2 मिनट में तैयार · ₹${minPrice} से`,
    catalogTitle: 'अपनी थीम चुनें',
    catalogSubtitle: 'गिफ्ट, शादी, दुकान और झटपट पोर्टफोलियो — 2 मिनट में WhatsApp पर शेयर करें।',
    desktopPrimary: 'थीम देखें',
    desktopSecondary: 'विवाह सूट्स →',
    browseAll: 'सभी थीम देखें →',
    browseWeddings: 'सभी विवाह सूट्स देखें →',
  },
} as const;

const HERO_DEMO_IDS = [
  { id: 'birthday-confetti-01', shortLabel: 'Birthday' },
  { id: 'will-you-01', shortLabel: 'Love Note' },
  { id: 'travel-voyage-01', shortLabel: 'Travel Ink' },
  { id: 'wedding-emerald-01', shortLabel: 'Royal Vivah' },
] as const;

const POPULAR_HOME_IDS = [
  'will-you-01',
  'wedding-emerald-01',
  'birthday-confetti-01',
  'maan-jao-01',
  'birthday-ashirwad-01',
  'travel-voyage-01',
  'cafe-artisan-01',
  'our-timeline-01',
  'creative-voxel-01',
] as const;

type HomeFilterId =
  | 'popular'
  | 'wedding'
  | 'birthday'
  | 'love'
  | 'travel'
  | 'business'
  | 'portfolio';

const HOME_FILTER_TABS: ReadonlyArray<{ id: HomeFilterId; label: string }> = [
  { id: 'popular', label: 'Popular' },
  { id: 'wedding', label: 'Weddings' },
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
  const [activeCategory, setActiveCategory] = useState<HomeFilterId>('popular');

  const sampleTheme = useMemo(
    () =>
      heroCandidates.find((entry) => entry.theme.id === heroThemeId)?.theme ??
      heroCandidates[0]?.theme ??
      themes[0],
    [heroCandidates, heroThemeId, themes],
  );

  const lowestReadyMadePrice = useMemo(() => {
    const prices = themes.filter((t) => t.occasion !== 'wedding').map((t) => t.price.base);
    return prices.length > 0 ? Math.min(...prices) : 49;
  }, [themes]);

  const visibleThemes = useMemo(() => {
    if (activeCategory === 'popular') {
      const byId = new Map(themes.map((t) => [t.id, t]));
      const picked: ThemeManifest[] = [];
      for (const id of POPULAR_HOME_IDS) {
        const item = byId.get(id);
        if (item) {
          picked.push(item);
          if (picked.length >= 8) break;
        }
      }
      if (picked.length < 8) {
        for (const item of themes) {
          if (!picked.some((p) => p.id === item.id)) {
            picked.push(item);
            if (picked.length >= 8) break;
          }
        }
      }
      return picked;
    }

    if (activeCategory === 'love') {
      return themes.filter(
        (t) => t.occasion === 'love' || t.occasion === 'anniversary' || t.occasion === 'family',
      );
    }

    return themes.filter((t) => t.occasion === activeCategory);
  }, [themes, activeCategory]);

  const availableTabs = useMemo(
    () =>
      HOME_FILTER_TABS.filter((tab) => {
        if (tab.id === 'popular') return true;
        if (tab.id === 'love') {
          return themes.some(
            (t) => t.occasion === 'love' || t.occasion === 'anniversary' || t.occasion === 'family',
          );
        }
        return themes.some((t) => t.occasion === tab.id);
      }),
    [themes],
  );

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
      {/* 1. Storefront-First Header (Compact on Mobile, Split Live Preview on Desktop) */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#FFF8FA] via-[#FEFDFB] to-white lg:border-b lg:border-webzy-ink/[0.06]">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-6 px-4 pb-2 pt-5 sm:px-6 sm:pt-7 lg:grid-cols-12 lg:gap-12 lg:py-14">
          <div className="text-left lg:col-span-6">
            <h1 className="font-heading text-[26px] font-bold leading-[1.13] tracking-tight text-webzy-ink sm:text-4xl lg:text-[52px]">
              {heroCopy.headline}
            </h1>

            <p className="mt-2 text-sm font-medium leading-snug text-webzy-ink/75 sm:mt-3 sm:text-base lg:text-lg">
              {heroCopy.sub(lowestReadyMadePrice)}
            </p>

            {/* Desktop-only action buttons (Mobile jumps straight to pills + product grid below) */}
            <div className="mt-7 hidden flex-wrap items-center gap-3 lg:flex">
              <Link
                href="/themes"
                className="btn-spring inline-flex min-h-[48px] items-center justify-center rounded-full bg-webzy-primary px-7 text-sm font-bold text-white shadow-btn-primary transition hover:opacity-95"
              >
                {heroCopy.desktopPrimary}
              </Link>
              <Link
                href="/weddings"
                className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-webzy-ink/15 bg-white px-5 text-sm font-semibold text-webzy-ink transition hover:border-webzy-primary/40 hover:text-webzy-primary"
              >
                {heroCopy.desktopSecondary}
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
                {heroCandidates.map((entry, idx) => {
                  const active = sampleTheme?.id === entry.theme.id;
                  return (
                    <button
                      key={entry.theme.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      tabIndex={active ? 0 : -1}
                      onClick={() => setHeroThemeId(entry.theme.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowRight') {
                          e.preventDefault();
                          const next = heroCandidates[(idx + 1) % heroCandidates.length];
                          if (next) setHeroThemeId(next.theme.id);
                        } else if (e.key === 'ArrowLeft') {
                          e.preventDefault();
                          const prev =
                            heroCandidates[(idx - 1 + heroCandidates.length) % heroCandidates.length];
                          if (prev) setHeroThemeId(prev.theme.id);
                        } else if (e.key === 'Home') {
                          e.preventDefault();
                          if (heroCandidates[0]) setHeroThemeId(heroCandidates[0].theme.id);
                        } else if (e.key === 'End') {
                          e.preventDefault();
                          const last = heroCandidates[heroCandidates.length - 1];
                          if (last) setHeroThemeId(last.theme.id);
                        }
                      }}
                      className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-webzy-ink text-white'
                          : 'text-webzy-ink/70 hover:text-webzy-ink'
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

      {/* 2. Immediate Unified Product Catalog (Starts Inside First Mobile Viewport) */}
      <section className="mx-auto max-w-6xl px-4 pb-12 pt-3 sm:px-6 sm:pb-16 lg:pt-14">
        <div className="hidden items-end justify-between gap-4 lg:flex">
          <div>
            <h2 className="font-heading text-3xl font-bold tracking-tight text-webzy-ink">
              {heroCopy.catalogTitle}
            </h2>
            <p className="mt-1 text-sm text-webzy-ink/60">{heroCopy.catalogSubtitle}</p>
          </div>
          <Link
            href={activeCategory === 'wedding' ? '/weddings' : '/themes'}
            className="inline-flex min-h-[40px] shrink-0 items-center text-sm font-semibold text-webzy-primary hover:underline"
          >
            {activeCategory === 'wedding' ? heroCopy.browseWeddings : heroCopy.browseAll}
          </Link>
        </div>

        {/* Clean Single-Tap Occasion Filter Pills */}
        <div className="-mx-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-4 pb-1 scrollbar-none sm:mx-0 sm:gap-2 sm:px-0 lg:mt-5">
          {availableTabs.map((tab) => {
            const active = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveCategory(tab.id)}
                className={`inline-flex min-h-[42px] shrink-0 items-center whitespace-nowrap rounded-full px-4 text-xs font-semibold transition sm:min-h-[44px] ${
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

        {/* Direct 2-Column Mobile / 4-Column Desktop Product Grid */}
        <div className="mt-3.5 grid grid-cols-2 gap-3 sm:mt-5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          {visibleThemes.map((theme, idx) => (
            <ThemeCard key={theme.id} theme={theme} priority={idx < 4} />
          ))}
        </div>

        {/* Single Clean Footer Action After Scanning Products */}
        <div className="mt-7 flex justify-center">
          <Link
            href={activeCategory === 'wedding' ? '/weddings' : '/themes'}
            className="btn-spring inline-flex min-h-[44px] items-center justify-center rounded-full border border-webzy-ink/15 bg-white px-6 text-xs font-bold text-webzy-ink transition hover:border-webzy-primary hover:text-webzy-primary sm:text-sm"
          >
            {activeCategory === 'wedding' ? heroCopy.browseWeddings : heroCopy.browseAll}
          </Link>
        </div>
      </section>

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
