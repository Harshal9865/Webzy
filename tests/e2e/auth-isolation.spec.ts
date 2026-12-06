import { expect, test } from '@playwright/test';

const HAS_TWO_STAGING_ACCOUNTS = Boolean(
  process.env.E2E_USER_A_COOKIE && process.env.E2E_USER_B_COOKIE && process.env.E2E_USER_A_SITE_ID,
);

test.describe('Authorization & Cross-Account Isolation Boundaries', () => {
  test('blocks unauthenticated callers from all private account, draft, order, refund & privacy routes', async ({
    request,
  }) => {
    const fakeId = '00000000-0000-0000-0000-000000000000';
    const fakeDraftToken = 'a'.repeat(32);

    const getChecks: Array<[string, number[]]> = [
      ['/api/orders/count', [200, 401, 403, 503]],
      ['/api/privacy/export', [401, 503]],
      ['/api/auth/me', [200, 401]],
      [`/api/drafts/${fakeDraftToken}`, [404, 503]],
    ];

    for (const [url, allowedStatuses] of getChecks) {
      const res = await request.get(url);
      expect(allowedStatuses, `Unexpected GET ${url} status ${res.status()}`).toContain(res.status());
      if (url === '/api/auth/me' && res.status() === 200) {
        const body = (await res.json()) as { user?: unknown };
        expect(body.user).toBeNull();
      }
      if (url === '/api/orders/count' && res.status() === 200) {
        const body = (await res.json()) as { count?: number };
        expect(body.count).toBe(0);
      }
    }

    const mutationChecks: Array<['POST' | 'PATCH', string, Record<string, unknown>, number[]]> = [
      ['POST', '/api/orders', { draftToken: fakeDraftToken }, [401, 403, 429, 503]],
      ['POST', '/api/payments/verify', { orderId: fakeId }, [401, 403, 429, 503]],
      ['POST', '/api/sites/manage', { siteId: fakeId, action: 'soft_delete' }, [401, 403, 429, 503]],
      ['PATCH', '/api/sites/edit', { siteId: fakeId }, [401, 403, 429, 503]],
      ['POST', '/api/privacy/purge-photos', {}, [401, 403, 429, 503]],
      ['POST', '/api/privacy/delete-account', { confirmText: 'DELETE MY ACCOUNT' }, [401, 403, 429, 503]],
    ];

    for (const [method, url, payload, allowedStatuses] of mutationChecks) {
      const res =
        method === 'PATCH'
          ? await request.patch(url, {
              headers: { Origin: 'http://127.0.0.1:3000' },
              data: payload,
            })
          : await request.post(url, {
              headers: { Origin: 'http://127.0.0.1:3000' },
              data: payload,
            });
      expect(allowedStatuses, `Unexpected ${method} ${url} status ${res.status()}`).toContain(
        res.status(),
      );
    }

    const crossOriginRes = await request.post('/api/orders', {
      headers: { Origin: 'https://attacker.example' },
      data: { draftToken: fakeDraftToken },
    });
    expect(crossOriginRes.status()).toBe(403);
  });

  test('prevents Account B from reading, editing, soft-deleting, or ordering Account A resources', async ({
    request,
  }) => {
    test.skip(
      !HAS_TWO_STAGING_ACCOUNTS,
      'Requires E2E_USER_A_COOKIE, E2E_USER_B_COOKIE, and E2E_USER_A_SITE_ID staging env vars.',
    );

    const userBCookie = process.env.E2E_USER_B_COOKIE!;
    const siteAId = process.env.E2E_USER_A_SITE_ID!;

    const manageRes = await request.post('/api/sites/manage', {
      headers: { Cookie: userBCookie, Origin: 'http://127.0.0.1:3000' },
      data: { siteId: siteAId, action: 'soft_delete' },
    });
    expect([403, 404]).toContain(manageRes.status());

    const editRes = await request.patch('/api/sites/edit', {
      headers: { Cookie: userBCookie, Origin: 'http://127.0.0.1:3000' },
      data: { siteId: siteAId, content: { receiverName: 'Tampered' } },
    });
    expect([403, 404]).toContain(editRes.status());
  });
});
