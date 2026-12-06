export type ReconciliationSeverity = 'critical' | 'high' | 'medium';

export type ReconciliationIssueCode =
  | 'PAID_WITHOUT_SITE'
  | 'PAID_WITHOUT_INVOICE'
  | 'PAID_WITHOUT_PAYMENT_RECORD'
  | 'AMOUNT_MISMATCH'
  | 'ORPHANED_CAPTURED_PAYMENT'
  | 'STALE_PENDING_ORDER';

export interface ReconciliationOrderRow {
  id: string;
  status: string;
  amount_paise: number;
  invoice_no?: string | null;
  created_at: string;
}

export interface ReconciliationPaymentRow {
  id: string;
  order_id: string;
  provider_payment_id?: string | null;
  status: string;
  amount_paise?: number | null;
}

export interface ReconciliationSiteRow {
  id: string;
  order_id: string;
  slug?: string | null;
  status?: string | null;
}

export interface ReconciliationInvoiceRow {
  id: string;
  order_id: string;
  number: string;
}

export interface ReconciliationIssue {
  code: ReconciliationIssueCode;
  severity: ReconciliationSeverity;
  orderId: string;
  detail: string;
}

export interface ReconciliationReport {
  ok: boolean;
  checkedOrders: number;
  checkedPayments: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  issues: ReconciliationIssue[];
}

const SETTLED_ORDER_STATUSES = new Set(['paid', 'published']);
const CAPTURED_PAYMENT_STATUSES = new Set(['captured', 'paid', 'settled']);

/**
 * Compares orders, payments, sites, and invoices to surface ledger mismatches
 * without mutating any database state (Playbook Phase 8 #6).
 */
export function reconcileOrdersLedger(input: {
  orders: readonly ReconciliationOrderRow[];
  payments: readonly ReconciliationPaymentRow[];
  sites: readonly ReconciliationSiteRow[];
  invoices: readonly ReconciliationInvoiceRow[];
  nowMs?: number;
  stalePendingMinutes?: number;
}): ReconciliationReport {
  const nowMs = input.nowMs ?? Date.now();
  const staleCutoffMs = (input.stalePendingMinutes ?? 15) * 60 * 1000;

  const ordersById = new Map<string, ReconciliationOrderRow>();
  for (const order of input.orders) {
    ordersById.set(order.id, order);
  }

  const sitesByOrderId = new Map<string, ReconciliationSiteRow>();
  for (const site of input.sites) {
    sitesByOrderId.set(site.order_id, site);
  }

  const invoicesByOrderId = new Map<string, ReconciliationInvoiceRow>();
  for (const inv of input.invoices) {
    invoicesByOrderId.set(inv.order_id, inv);
  }

  const capturedPaymentsByOrderId = new Map<string, ReconciliationPaymentRow[]>();
  const issues: ReconciliationIssue[] = [];

  for (const payment of input.payments) {
    const isCaptured = CAPTURED_PAYMENT_STATUSES.has(payment.status);
    if (!isCaptured) continue;

    const list = capturedPaymentsByOrderId.get(payment.order_id) ?? [];
    list.push(payment);
    capturedPaymentsByOrderId.set(payment.order_id, list);

    const order = ordersById.get(payment.order_id);
    if (!order) {
      issues.push({
        code: 'ORPHANED_CAPTURED_PAYMENT',
        severity: 'critical',
        orderId: payment.order_id,
        detail: `Captured payment ${payment.provider_payment_id || payment.id} references missing order.`,
      });
      continue;
    }

    if (!SETTLED_ORDER_STATUSES.has(order.status) && order.status !== 'refunded') {
      issues.push({
        code: 'ORPHANED_CAPTURED_PAYMENT',
        severity: 'critical',
        orderId: order.id,
        detail: `Captured payment ${payment.provider_payment_id || payment.id} exists while order status is '${order.status}'.`,
      });
    }

    if (
      typeof payment.amount_paise === 'number' &&
      Number.isFinite(payment.amount_paise) &&
      payment.amount_paise !== order.amount_paise
    ) {
      issues.push({
        code: 'AMOUNT_MISMATCH',
        severity: 'critical',
        orderId: order.id,
        detail: `Order amount (${order.amount_paise} paise) differs from payment amount (${payment.amount_paise} paise).`,
      });
    }
  }

  for (const order of input.orders) {
    if (SETTLED_ORDER_STATUSES.has(order.status)) {
      if (!sitesByOrderId.has(order.id)) {
        issues.push({
          code: 'PAID_WITHOUT_SITE',
          severity: 'critical',
          orderId: order.id,
          detail: `Order status is '${order.status}' but no published site row exists.`,
        });
      }

      if (!order.invoice_no || !invoicesByOrderId.has(order.id)) {
        issues.push({
          code: 'PAID_WITHOUT_INVOICE',
          severity: 'high',
          orderId: order.id,
          detail: `Order status is '${order.status}' without a matching invoice record.`,
        });
      }

      const captured = capturedPaymentsByOrderId.get(order.id) ?? [];
      if (captured.length === 0) {
        issues.push({
          code: 'PAID_WITHOUT_PAYMENT_RECORD',
          severity: 'high',
          orderId: order.id,
          detail: `Order status is '${order.status}' without a captured payment ledger row.`,
        });
      }
    } else if (order.status === 'payment_pending') {
      const createdMs = Date.parse(order.created_at);
      if (!Number.isNaN(createdMs) && nowMs - createdMs > staleCutoffMs) {
        issues.push({
          code: 'STALE_PENDING_ORDER',
          severity: 'medium',
          orderId: order.id,
          detail: `Order has been payment_pending for over ${input.stalePendingMinutes ?? 15} minutes.`,
        });
      }
    }
  }

  const criticalCount = issues.filter((i) => i.severity === 'critical').length;
  const highCount = issues.filter((i) => i.severity === 'high').length;
  const mediumCount = issues.filter((i) => i.severity === 'medium').length;

  return {
    ok: criticalCount === 0 && highCount === 0,
    checkedOrders: input.orders.length,
    checkedPayments: input.payments.length,
    criticalCount,
    highCount,
    mediumCount,
    issues,
  };
}
