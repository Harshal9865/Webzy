import { describe, expect, it, vi } from 'vitest';
import { computeHmacSha256Hex, MockPaymentProvider, RazorpayPaymentProvider } from '../server';

describe('@webzy/core MockPaymentProvider & webhook signatures', () => {
  it('signs and verifies checkout + raw webhook HMAC SHA-256 signatures', async () => {
    const secret = 'test-webhook-secret-32-chars-minimum';
    const provider = new MockPaymentProvider({ webhookSecret: secret });

    const gwOrder = await provider.createOrder({
      internalOrderId: 'ord_1',
      amountPaise: 9900,
      currency: 'INR',
      receipt: 'rcpt_1',
    });
    expect(gwOrder.providerOrderId.startsWith('order_mock_')).toBe(true);

    const paymentId = 'pay_mock_12345';
    const sig = computeHmacSha256Hex(secret, `${gwOrder.providerOrderId}|${paymentId}`);
    expect(
      provider.verifyCheckoutSignature({
        providerOrderId: gwOrder.providerOrderId,
        providerPaymentId: paymentId,
        signature: sig,
      }),
    ).toBe(true);
    expect(
      provider.verifyCheckoutSignature({
        providerOrderId: gwOrder.providerOrderId,
        providerPaymentId: paymentId,
        signature: 'wrong-signature',
      }),
    ).toBe(false);

    const rawBody = JSON.stringify({
      id: 'evt_mock_001',
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: paymentId,
            order_id: gwOrder.providerOrderId,
            amount: 9900,
            currency: 'INR',
          },
        },
      },
    });
    const webhookSig = computeHmacSha256Hex(secret, rawBody);
    expect(provider.verifyWebhook(rawBody, webhookSig)).toBe(true);
    expect(provider.verifyWebhook(rawBody, 'bad')).toBe(false);

    const parsed = provider.parseEvent(rawBody, null);
    expect(parsed.eventType).toBe('payment.captured');
    expect(parsed.providerOrderId).toBe(gwOrder.providerOrderId);
    expect(parsed.amountPaise).toBe(9900);
  });

  it('implements Razorpay REST createOrder, fetchPaymentStatus, refund, and signature checks', async () => {
    const provider = new RazorpayPaymentProvider({
      RAZORPAY_KEY_ID: 'rzp_test_key_id_123',
      RAZORPAY_KEY_SECRET: 'rzp_test_key_secret_456',
      RAZORPAY_WEBHOOK_SECRET: 'rzp_test_webhook_secret_789',
    } as NodeJS.ProcessEnv);

    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'order_RzpTest123',
          amount: 4900,
          currency: 'INR',
          receipt: 'rcpt_1',
          status: 'created',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            { id: 'pay_Rzp1', status: 'failed', amount: 4900, created_at: 100 },
            { id: 'pay_Rzp2', status: 'captured', amount: 4900, created_at: 200 },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'rfnd_Rzp1',
          status: 'processed',
        }),
      });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      const order = await provider.createOrder({
        internalOrderId: 'ord_internal_1',
        amountPaise: 4900,
        currency: 'INR',
        receipt: 'rcpt_1',
      });
      expect(order.providerOrderId).toBe('order_RzpTest123');
      expect(order.amountPaise).toBe(4900);
      expect(order.currency).toBe('INR');

      const status = await provider.fetchPaymentStatus('order_RzpTest123');
      expect(status.status).toBe('captured');
      expect(status.providerPaymentId).toBe('pay_Rzp2');
      expect(status.amountPaise).toBe(4900);

      const refund = await provider.refund({
        providerPaymentId: 'pay_Rzp2',
        amountPaise: 4900,
        idempotencyKey: 'refund:order:1',
        reason: 'Customer requested within 24 hours',
      });
      expect(refund.providerRefundId).toBe('rfnd_Rzp1');
      expect(refund.status).toBe('processed');

      const sig = computeHmacSha256Hex('rzp_test_key_secret_456', 'order_RzpTest123|pay_Rzp2');
      expect(
        provider.verifyCheckoutSignature({
          providerOrderId: 'order_RzpTest123',
          providerPaymentId: 'pay_Rzp2',
          signature: sig,
        }),
      ).toBe(true);
      expect(
        provider.verifyCheckoutSignature({
          providerOrderId: 'order_RzpTest123',
          providerPaymentId: 'pay_Rzp2',
          signature: 'bad',
        }),
      ).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
