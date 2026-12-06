# Webzy Design System & Token Audit (`docs/DESIGN_SYSTEM.md`)

> Playbook Phase 3 deliverable — audited directly against [tailwind.config.ts](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/tailwind.config.ts), [globals.css](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/globals.css), and [layout.tsx](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/layout.tsx).

## 1. Brand Feel
**Warm, festive, handcrafted** — editorial typography paired with crisp tactile cards, soft rose/ivory surfaces, and high-contrast ink.

## 2. Core Color Tokens & WCAG AA Contrast Audit
Defined in [tailwind.config.ts](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/tailwind.config.ts#L14-L21):

| Token | Hex | Usage | Paired Background | Approx. Contrast Ratio | WCAG AA Status |
|---|---|---|---|---:|---|
| `webzy-ink` | `#2B1B2E` | Primary body & heading text | `#FFFFFF` / `#FFF5F8` | `15.4:1` / `14.5:1` | **PASS (AAA)** |
| `webzy-primary` | `#E11D63` | Primary CTA background / brand accent | `#FFFFFF` (white text on primary) | `4.73:1` | **PASS (AA)** for normal & bold text |
| `webzy-primary` | `#E11D63` | Accent text on soft surface | `#FFF5F8` (`webzy-surface`) | `4.46:1` | **Borderline for <18px text** — use `#C81554` or `font-semibold >= 18px` for small links on `#FFF5F8` |
| `webzy-accent` | `#F59E0B` | Decorative badges / stars / borders | `#2B1B2E` (`webzy-ink` text on accent) | `8.5:1` | **PASS** (Never use white text on `#F59E0B` — fails AA at `2.15:1`) |
| `webzy-surface` | `#FFF5F8` | Soft rose tinted panels | Paired with `#2B1B2E` ink | `14.5:1` | **PASS (AAA)** |
| `webzy-tint` | `#FFE8EF` | Subtle borders & pill backgrounds | Paired with `#2B1B2E` ink | `13.2:1` | **PASS (AAA)** |

**Audit finding:** Storefront uses Tailwind utility tokens (`webzy-*`), while individual celebration/wedding themes carry theme-specific palettes inside `packages/themes` manifests (`palette: { primary, secondary, surface, ink }`). Never use `#F59E0B` with white text.

## 3. Typography & Font-Loading Strategy
Audited from [layout.tsx](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/layout.tsx#L26-L128):
- **Core Storefront Pair (2 preloaded fonts):**
  - Display headings: `Fraunces` (`--font-fraunces`, `display: 'swap'`, preloaded)
  - UI & body: `Plus Jakarta Sans` (`--font-jakarta`, `display: 'swap'`, preloaded)
  - Devanagari fallback: `Noto Sans Devanagari` (`--font-devanagari`, `preload: false` — downloads only when Hindi characters render)
- **Theme-Specific Accent Fonts (11 additional families, all `preload: false`):** `Cormorant Garamond`, `Pinyon Script`, `Noto Serif Gujarati`, `Bricolage Grotesque`, `Caveat`, `Fredoka`, `Instrument Serif`, `Newsreader`, `Silkscreen`, `Playfair Display`, `Bebas Neue`.
- **Performance note (Phase 12 link):** Keeping `preload: false` on all 12 non-core fonts prevents render-blocking on `/`, **but** defining 14 Google fonts in the root `<html>` still adds CSS font-face declarations to every page. Good enough for launch; post-launch consider loading wedding/theme-only fonts inside theme layouts if Lighthouse flags font CSS payload.

## 4. Breakpoints, Spacing, Elevation & Motion
- **Breakpoints:** Mobile-first `360px` base, `xs: 420px`, `sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`.
- **Tap targets:** Minimum `44px x 44px` on mobile navigation, checkout add-ons, PIN keypad, and WhatsApp share buttons.
- **Elevation utilities ([globals.css](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/globals.css#L43-L109)):** `.glass-nav`, `.glass-panel`, `.card-physical`, `.btn-spring`, `.interactive-card`.
- **Motion rules:** Interactive hover/press feedback `150ms–220ms` (`cubic-bezier(0.16, 1, 0.3, 1)`). `prefers-reduced-motion: reduce` is enforced globally and for `.wedding-scroll-root` ([globals.css](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/globals.css#L345-L352), [L467-L474](file:///c:/Users/Harshal/Desktop/Webzy/apps/web/src/app/globals.css#L467-L474)).

## 5. Asset & Icon Standards
- **Zero external hotlinks:** `0` Unsplash URLs in `apps/` or `packages/` (`WBZ-008`). All theme artwork lives locally under `apps/web/public/templates/`.
- **Zero pictorial Unicode emojis in code/UI copy** (`AGENTS.md` rule) — use crisp SVG/Lucide icons and handcrafted theme artwork.
- **User uploads:** Magic-byte validated, EXIF metadata stripped server-side, stored privately in `webzy-media`, capped at `12 MB` total per draft (`DEC-011`).

## 6. Voice & Tone Guide (5 Do / Don't Examples)
1. **Do:** `"Create a personal link in 3 minutes — preview free before paying."` | **Don't:** `"Leverage our revolutionary seamless AI-powered greeting platform."`
2. **Do:** `"You have 48 hours after publishing to fix typos for free."` | **Don't:** `"Post-deployment content mutations are subject to SLA windows."`
3. **Do:** `"Payment didn't go through — nothing was charged. Try again or use another UPI app."` | **Don't:** `"Error 500: Settlement RPC exception."`
4. **Do:** `"Locked with a 4-digit PIN. Ask the sender for the code."` | **Don't:** `"Unauthorized 401: Invalid HMAC token."`
5. **Do:** `"Harsha & Team · Ready in Hinglish, Hindi & English."` | **Don't:** `"Lorem ipsum dolor sit amet — John Doe, Acme Corp."`
