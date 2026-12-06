/**
 * Phase 18.4 Outside-In Supabase BaaS Security Probe
 *
 * Tests your live STAGING Supabase project from the outside using ONLY the public
 * `NEXT_PUBLIC_SUPABASE_ANON_KEY` (never the service_role key):
 *   1. Attempts anonymous SELECT on every private table (must return 0 rows or 401/403).
 *   2. Attempts anonymous listing of the private `webzy-media` storage bucket (must fail/empty).
 *   3. Attempts anonymous invocation of every server-only SECURITY DEFINER RPC (must be rejected 401/403/404).
 *
 * Usage (PowerShell):
 *   $env:NEXT_PUBLIC_SUPABASE_URL="https://<staging-ref>.supabase.co"
 *   $env:NEXT_PUBLIC_SUPABASE_ANON_KEY="<staging-anon-key>"
 *   node infra/supabase/verify-rls-outside-in.mjs
 *
 * NEVER run against production. Run on staging after applying migrations 0001..0017.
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
const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

if (!supabaseUrl || !anonKey || supabaseUrl.includes('<') || anonKey.includes('<')) {
  console.error(
    'SKIPPED: Set real NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local (or env) to run the outside-in RLS probe.',
  );
  process.exit(2);
}

const PRIVATE_TABLES = [
  'profiles',
  'consent_log',
  'drafts',
  'coupons',
  'referrals',
  'orders',
  'payments',
  'payment_events',
  'refunds',
  'invoices',
  'sites',
  'assets',
  'site_events',
  'site_revisions',
  'site_pin_attempts',
  'requests',
  'quotes',
  'meetings',
  'reports',
  'moderation_log',
  'jobs',
  'audit_log',
  'asset_log',
  'rate_limits',
  'invoice_counters',
  'mock_gateway_orders',
  'custom_requests',
  'takedown_requests',
  'business_waitlist',
  'platform_settings',
];

const PRIVILEGED_RPCS = [
  {
    name: 'settle_order_payment_tx',
    body: {
      p_order_id: '00000000-0000-0000-0000-000000000000',
      p_provider_payment_id: 'probe',
      p_event_id: 'probe',
      p_amount_paise: 100,
      p_raw_event: {},
      p_slug: 'probe-slug',
      p_fy: '2026-27',
    },
  },
  {
    name: 'issue_invoice_for_order',
    body: {
      p_order_id: '00000000-0000-0000-0000-000000000000',
      p_is_test: true,
      p_fy: '2026-27',
    },
  },
  {
    name: 'claim_jobs',
    body: { p_worker_id: 'probe-worker', p_limit: 1, p_lease_seconds: 10 },
  },
  {
    name: 'claim_anonymous_draft',
    body: { p_token_hash: 'probe', p_user_id: '00000000-0000-0000-0000-000000000000' },
  },
  {
    name: 'consume_rate_limit',
    body: { p_key: 'probe:anon', p_max_hits: 5, p_window_seconds: 60 },
  },
  {
    name: 'append_wedding_rsvp',
    body: { p_site_id: '00000000-0000-0000-0000-000000000000', p_entry: {} },
  },
  {
    name: 'get_admin_order_metrics',
    body: {},
  },
];

const headers = {
  apikey: anonKey,
  Authorization: `Bearer ${anonKey}`,
  'Content-Type': 'application/json',
};

async function main() {
  const failures = [];

  // 1. Probe private tables via PostgREST
  for (const table of PRIVATE_TABLES) {
    const res = await fetch(`${supabaseUrl}/rest/v1/${table}?select=*&limit=1`, {
      method: 'GET',
      headers,
    });
    if (res.status === 200) {
      const rows = await res.json().catch(() => []);
      if (Array.isArray(rows) && rows.length > 0) {
        failures.push(`TABLE LEAK: anon SELECT on public.${table} returned ${rows.length} row(s)!`);
      }
    }
  }

  // 2. Probe private storage bucket listing
  const bucketRes = await fetch(`${supabaseUrl}/storage/v1/object/list/webzy-media`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prefix: '', limit: 5 }),
  });
  if (bucketRes.status === 200) {
    const objects = await bucketRes.json().catch(() => []);
    if (Array.isArray(objects) && objects.length > 0) {
      failures.push(`STORAGE LEAK: anon listed ${objects.length} object(s) in private bucket webzy-media!`);
    }
  }

  // 3. Probe privileged SECURITY DEFINER RPCs
  for (const rpc of PRIVILEGED_RPCS) {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${rpc.name}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(rpc.body),
    });
    // Expected: 401/403 (permission denied for function) or 404 (not exposed).
    // Any 200 or 400/500 from inside the function body means anon was allowed to execute it!
    if (res.status !== 401 && res.status !== 403 && res.status !== 404) {
      const snippet = (await res.text()).slice(0, 160);
      failures.push(
        `RPC EXPOSURE: anon was permitted to execute public.${rpc.name} (HTTP ${res.status}): ${snippet}`,
      );
    }
  }

  if (failures.length > 0) {
    console.error(`FAILED (${failures.length} security issue(s) found):`);
    for (const f of failures) {
      console.error('  -', f);
    }
    process.exit(1);
  }

  console.info(
    `PASS: Verified ${PRIVATE_TABLES.length} private tables, private bucket webzy-media, and ${PRIVILEGED_RPCS.length} privileged RPCs reject anonymous access.`,
  );
}

main().catch((err) => {
  console.error('Probe error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
