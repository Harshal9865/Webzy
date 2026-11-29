import { expect, test } from '@playwright/test';

test.describe('Webzy Mobile Storefront & Critical Journeys (390x844 + Slow 4G)', () => {
  test('renders key public routes cleanly on mobile slow-4G without overflow or console errors', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // Apply Slow-4G emulation via Chromium CDP when available
    try {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        downloadThroughput: 196_608, // ~1.6 Mbps Slow 4G
        uploadThroughput: 98_304,
        latency: 150,
      });
    } catch {
      // Non-Chromium fallback
    }

    const routes = ['/', '/themes', '/pricing', '/studio', '/privacy', '/terms', '/refund', '/takedown'];
    for (const route of routes) {
      const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(res?.status()).toBeLessThan(400);

      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflowPx, `Horizontal overflow on ${route}`).toBeLessThanOrEqual(2);
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Browser console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('navigates theme -> builder wizard validation and verifies noindex on private routes', async ({
    page,
    request,
  }) => {
    await page.goto('/create/birthday-confetti-01', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toBeVisible();

    const receiverInput = page.locator('input[type="text"]').first();
    await receiverInput.fill('Aarav');
    await expect(receiverInput).toHaveValue('Aarav');

    const healthRes = await request.get('/api/health');
    expect(healthRes.status()).toBe(200);
    const healthJson = (await healthRes.json()) as { status?: string };
    expect(healthJson.status).toBeTruthy();

    for (const privateRoute of ['/login', '/account', '/orders', '/profile']) {
      const res = await request.get(privateRoute);
      const robots = res.headers()['x-robots-tag'] || '';
      expect(robots.toLowerCase(), `Missing noindex on ${privateRoute}`).toContain('noindex');
    }
  });
});
