import { describe, expect, it } from 'vitest';
import { reconcileOrdersLedger } from '../index';

describe('Phase 8 Orders/Payments Reconciliation Engine', () => {
  const nowMs = Date.UTC(2026, 11, 6, 12, 0, 0);

  it('returns ok=true with zero issues for a balanced ledger', () => {
    const report = reconcileOrdersLedger({
      orders: [
        {
          id: 'ord-1',
          status: 'published',
          amount_paise: 49900,
          invoice_no: 'TEST-WEBZY/2026-27/000001',
          created_at: '2026-12-06T10:00:00.000Z',
        },
        {
          id: 'ord-2',
          status: 'payment_pending',
          amount_paise: 4900,
          invoice_no: null,
          created_at: '2026-12-06T11:55:00.000Z',
        },
      ],
      payments: [
        {
          id: 'pay-1',
          order_id: 'ord-1',
          provider_payment_id: 'pay_mock_1',
          status: 'captured',
          amount_paise: 49900,
        },
      ],
      sites: [{ id: 'site-1', order_id: 'ord-1', slug: 'sharma-wedding', status: 'live' }],
      invoices: [{ id: 'inv-1', order_id: 'ord-1', number: 'TEST-WEBZY/2026-27/000001' }],
      nowMs,
    });

    expect(report.ok).toBe(true);
    expect(report.criticalCount).toBe(0);
    expect(report.highCount).toBe(0);
    expect(report.mediumCount).toBe(0);
    expect(report.issues).toEqual([]);
  });

  it('flags paid-without-site, missing invoice, missing payment, amount mismatch, orphaned capture & stale pending', () => {
    const report = reconcileOrdersLedger({
      orders: [
        {
          id: 'ord-broken',
          status: 'paid',
          amount_paise: 4900,
          invoice_no: null,
          created_at: '2026-12-06T09:00:00.000Z',
        },
        {
          id: 'ord-orphan',
          status: 'payment_pending',
          amount_paise: 49900,
          invoice_no: null,
          created_at: '2026-12-06T09:00:00.000Z',
        },
      ],
      payments: [
        {
          id: 'pay-orphan',
          order_id: 'ord-orphan',
          provider_payment_id: 'pay_test_99',
          status: 'captured',
          amount_paise: 49000, // mismatch vs 49900
        },
      ],
      sites: [],
      invoices: [],
      nowMs,
      stalePendingMinutes: 15,
    });

    expect(report.ok).toBe(false);
    const codes = report.issues.map((i) => i.code);
    expect(codes).toContain('PAID_WITHOUT_SITE');
    expect(codes).toContain('PAID_WITHOUT_INVOICE');
    expect(codes).toContain('PAID_WITHOUT_PAYMENT_RECORD');
    expect(codes).toContain('ORPHANED_CAPTURED_PAYMENT');
    expect(codes).toContain('AMOUNT_MISMATCH');
    expect(codes).toContain('STALE_PENDING_ORDER');
    expect(report.criticalCount).toBe(3);
    expect(report.highCount).toBe(2);
    expect(report.mediumCount).toBe(1);
  });
});
