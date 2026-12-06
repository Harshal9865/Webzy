# Webzy Performance, SEO & Accessibility Audit (`docs/PERF_SEO_A11Y_AUDIT.md`)

> Playbook Phase 12 deliverable — code-verified fixes plus staging Lighthouse / WhatsApp preview verification checklist.

## 1. Fixes Applied in This Pass
1. **OpenGraph, Twitter Card & Canonical Metadata ([layout.tsx](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/layout.tsx#L130-L169)):**
   - Added `metadataBase`, `title.template`, `alternates.canonical`, `openGraph` (`locale: 'en_IN'`, `1200x630` bundled preview image `/templates/pricing/weddings-art.jpg`), and `twitter: summary_large_image`.
   - *Why it matters:* WhatsApp link previews rely on `og:title`, `og:description`, and `og:image`; without them, shared links look suspicious on Indian WhatsApp chats.
2. **Robots.txt Private-Route Alignment ([robots.ts](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/robots.ts#L12-L44)):**
   - Added `/weddings`, `/weddings/*`, `/studio`, `/how-it-works`, `/faq`, `/shipping` to `allow`.
   - Added previously missing private paths `/i/`, `/orders`, `/profile`, `/admin` to `disallow` (matching `X-Robots-Tag: noindex` in `next.config.ts`).
3. **Skip-to-Content Link & `<main id="main-content">` Landmark ([StorefrontChrome.tsx](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/components/shell/StorefrontChrome.tsx#L22-L43)):**
   - Keyboard users can skip header navigation in one Tab press.
4. **Global `:focus-visible` Keyboard Ring ([globals.css](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/globals.css#L112-L119)):**
   - High-visibility `#E11D63` 2px focus outline on keyboard navigation without affecting mouse taps.

---

## 2. Already Verified in Code & Automated Tests
- **Static asset caching & compression:** `compress: true`, `poweredByHeader: false`, immutable `1-year` cache headers on `/templates/:path*` ([next.config.ts](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/next.config.ts#L23-L37)).
- **Zero external image hotlinks:** `0` Unsplash URLs in `apps/` and `packages/`; all theme art bundled locally.
- **Font preloading discipline:** Only `Fraunces` and `Plus Jakarta Sans` preload at root; 12 regional/theme fonts have `preload: false` + `display: 'swap'` ([layout.tsx](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/layout.tsx#L26-L128)).
- **Reduced motion:** Global and wedding-scroll `prefers-reduced-motion: reduce` media queries enforced ([globals.css](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/globals.css#L345-L352), [L467-L474](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/globals.css#L467-L474)).
- **Sitemap:** Dynamic `sitemap.ts` includes all public routes and active theme demos.
- **Mobile layout E2E:** Playwright `390x844` Slow-4G passes across 8 routes with `0` horizontal overflow and `0` console/page errors.

---

## 3. Staging Manual Checks (`UNVERIFIED` Until Deployed)
- [ ] Run Chrome DevTools / PageSpeed Insights **Mobile Lighthouse** on `/`, `/weddings`, `/themes`, `/pricing` (Target: Performance `90+`, Accessibility `95+`, SEO `95+`, Best Practices `95+`).
- [ ] Paste staging URL into a real **WhatsApp chat** to verify title, description, and preview thumbnail render crisply.
- [ ] Submit `https://webzy.in/sitemap.xml` in **Google Search Console** after production DNS cutover.
- [ ] Verify keyboard-only navigation (`Tab` -> `Skip to main content` -> CTA) on desktop Chrome and Safari.
