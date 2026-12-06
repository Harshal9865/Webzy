import type { MetadataRoute } from 'next';
import { getWebzyPublicConfig } from '@webzy/core';

export default function robots(): MetadataRoute.Robots {
  const cfg = getWebzyPublicConfig();
  const baseUrl = cfg.webUrl.replace(/\/+$/, '');

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/weddings',
          '/weddings/*',
          '/themes',
          '/themes/*',
          '/studio',
          '/pricing',
          '/how-it-works',
          '/faq',
          '/request',
          '/contact',
          '/terms',
          '/privacy',
          '/refund',
          '/shipping',
          '/content-policy',
          '/takedown',
        ],
        disallow: [
          '/s/',
          '/i/',
          '/preview/',
          '/create/',
          '/checkout',
          '/mock-pay/',
          '/success/',
          '/edit/',
          '/account',
          '/orders',
          '/profile',
          '/login',
          '/auth/',
          '/admin',
          '/api/',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
