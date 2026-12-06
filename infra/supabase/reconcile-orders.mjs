/**
 * Phase 8 Read-Only Order / Payment / Site / Invoice Reconciliation CLI
 *
 * Inspects staging (or test) Supabase tables for ledger mismatches without mutating data:
 *   - PAID_WITHOUT_SITE (critical)
 *   - ORPHANED_CAPTURED_PAYMENT (critical)
 *   - AMOUNT_MISMATCH (critical)
 *   - PAID_WITHOUT_INVOICE (high)
 *   - PAID_WITHOUT_PAYMENT_RECORD (high)
 *   - STALE_PENDING_ORDER (medium, > 15 min)
 *
 * Usage (PowerShell):
 *   $env:NEXT_PUBLIC_SUPABASE_URL="https://<staging-ref>.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY="<staging-service-role-key>"
 *   node infra/supabase/reconcile-orders.mjs
 */

import fs from 'node:fs';
import path from 'node:path';

function loadEnvLocalIfNeeded() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    const existing = (process.env[key] || '').trim();
    if (!existing || existing.includes('<') || existing.includes('>')) {
      process.env[key] = val;
    }
  }
}

loadEnvLocalIfNeeded();

const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!supabaseUrl || !serviceRoleKey || supabaseUrl.includes('<') || serviceRoleKey.includes('<')) {
  console.error(
    'SKIPPED: Set real NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local (or env) to run ledger reconciliation.',
  );
  process.exit(2);
}

const headers = {
  apikey: serviceRoleKey,
  Authorization: `Bearer ${serviceRoleKey}`,
  'Content-Type': 'application/json',
};

async function fetchTable(table, select) {
  const res = await fetch(`${supabaseUrl}/rest/v1/${table}?select=${encodeURIComponent(select)}&limit=500`, {
    method: 'GET',
    headers,
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch public.${table}: HTTP ${res.status}`);
  }
  const rows = await res.json();
  return Array.isArray(rows) ? rows : [];
}

async function main() {
  const [orders, payments, sites, invoices] = await Promise.all([
    fetchTable('orders', 'id,status,amount_paise,invoice_no,created_at'),
    fetchTable('payments', 'id,order_id,provider_payment_id,status,amount_paise'),
    fetchTable('sites', 'id,order_id,slug,status'),
    fetchTable('invoices', 'id,order_id,number'),
  ]);

  const settled = new Set(['paid', 'published']);
  const captured = new Set(['captured', 'paid', 'settled']);
  const ordersById = new Map(orders.map((o) => [o.id, o]));
  const sitesByOrder = new Map(sites.map((s) => [s.order_id, s]));
  const invoicesByOrder = new Map(invoices.map((i) => [i.order_id, i]));
  const capturedByOrder = new Map();
  const issues = [];
  const nowMs = Date.now();
  const staleCutoffMs = 15 * 60 * 1000;

  for (const p of payments) {
    if (!captured.has(p.status)) continue;
    const list = capturedByOrder.get(p.order_id) || [];
    list.push(p);
    capturedByOrder.set(p.order_id, list);

    const o = ordersById.get(p.order_id);
    if (!o || (!settled.has(o.status) && o.status !== 'refunded')) {
      issues.push({
        severity: 'critical',
        code: 'ORPHANED_CAPTURED_PAYMENT',
        orderId: p.order_id,
        detail: `Captured payment ${p.provider_payment_id || p.id} has order status '${o?.status || 'MISSING'}'.`,
      });
    } else if (typeof p.amount_paise === 'number' && p.amount_paise !== o.amount_paise) {
      issues.push({
        severity: 'critical',
        code: 'AMOUNT_MISMATCH',
        orderId: o.id,
        detail: `Order ${o.amount_paise} paise vs payment ${p.amount_paise} paise.`,
      });
    }
  }

  for (const o of orders) {
    if (settled.has(o.status)) {
      if (!sitesByOrder.has(o.id)) {
        issues.push({ severity: 'critical', code: 'PAID_WITHOUT_SITE', orderId: o.id, detail: 'Missing site row.' });
      }
      if (!o.invoice_no || !invoicesByOrder.has(o.id)) {
        issues.push({ severity: 'high', code: 'PAID_WITHOUT_INVOICE', orderId: o.id, detail: 'Missing invoice.' });
      }
      if (!(capturedByOrder.get(o.id)?.length > 0)) {
        issues.push({
          severity: 'high',
          code: 'PAID_WITHOUT_PAYMENT_RECORD',
          orderId: o.id,
          detail: 'Missing captured payment row.',
        });
      }
    } else if (o.status === 'payment_pending') {
      const createdMs = Date.parse(o.created_at);
      if (!Number.isNaN(createdMs) && nowMs - createdMs > staleCutoffMs) {
        issues.push({
          severity: 'medium',
          code: 'STALE_PENDING_ORDER',
          orderId: o.id,
          detail: 'Pending over 15 minutes.',
        });
      }
    }
  }

  const criticalOrHigh = issues.filter((i) => i.severity === 'critical' || i.severity === 'high');
  console.info(
    JSON.stringify(
      {
        ok: criticalOrHigh.length === 0,
        checkedOrders: orders.length,
        checkedPayments: payments.length,
        issueCount: issues.length,
        issues,
      },
      null,
      2,
    ),
  );

  if (criticalOrHigh.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Reconciliation error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
