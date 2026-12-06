'use client';

import { usePathname } from 'next/navigation';
import React from 'react';
import type { WebzyPublicConfig } from '@webzy/core';
import { CookieConsentBanner } from './CookieConsentBanner';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { WhatsAppHelpButton } from './WhatsAppHelpButton';

interface StorefrontChromeProps {
  config: WebzyPublicConfig;
  children: React.ReactNode;
}

export function StorefrontChrome({ config, children }: StorefrontChromeProps) {
  const pathname = usePathname();
  const isImmersiveView =
    pathname?.startsWith('/s/') ||
    pathname?.startsWith('/i/');

  if (isImmersiveView) {
    return (
      <main id="main-content" className="flex-1">
        {children}
      </main>
    );
  }

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-webzy-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <SiteHeader config={config} />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <SiteFooter config={config} />
      <WhatsAppHelpButton whatsappPhone={config.business.supportWhatsapp} />
      <CookieConsentBanner />
    </>
  );
}
