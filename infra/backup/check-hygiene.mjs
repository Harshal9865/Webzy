import fs from 'node:fs';
import path from 'node:path';

/**
 * Playbook Phase 17.12 & 18.2 Automated Code Hygiene & Security Gate (`npm run check:hygiene`)
 *
 * Enforces non-negotiable standards automatically on local runs and in CI:
 *   1. Zero live secrets (Razorpay live, Supabase secret, Google AIza, Stripe/webhook, private keys)
 *   2. Zero TODO/FIXME comments in sensitive folders (API routes, infra/, packages/core/src)
 *   3. Zero dangerouslySetInnerHTML in apps/ or packages/
 *   4. Zero external images.unsplash.com hotlinks in apps/ or packages/
 *   5. Zero console.log() calls in runtime app/package source code
 *   6. Zero SUPABASE_SERVICE_ROLE_KEY references inside frontend components
 */

const ROOT = process.cwd();
const IGNORE_DIRS = new Set(['node_modules', '.next', '.git', 'dist', 'playwright-report', 'test-results']);
const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.sql', '.css', '.json', '.example']);

const LIVE_SECRET_RE =
  /(rzp_live_[A-Za-z0-9]{8,}|sb_secret_[A-Za-z0-9_-]{12,}|re_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|sk_live_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9]{16,}|eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----)/;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (CODE_EXTS.has(path.extname(entry.name)) || entry.name === '.env.example') {
      out.push(full);
    }
  }
  return out;
}

function toPosixRel(absPath) {
  return path.relative(ROOT, absPath).split(path.sep).join('/');
}

function main() {
  const files = [
    ...walk(path.join(ROOT, 'apps')),
    ...walk(path.join(ROOT, 'packages')),
    ...walk(path.join(ROOT, 'infra')),
  ];
  const envExample = path.join(ROOT, '.env.example');
  if (fs.existsSync(envExample)) files.push(envExample);

  const violations = [];

  for (const absPath of files) {
    const rel = toPosixRel(absPath);
    if (rel === 'infra/backup/check-hygiene.mjs') continue;

    const text = fs.readFileSync(absPath, 'utf8');
    const lines = text.split(/\r?\n/);

    const isAppOrPkg = rel.startsWith('apps/') || rel.startsWith('packages/');
    const isRuntimeSrc =
      /^apps\/[^/]+\/src\//.test(rel) || /^packages\/[^/]+\/src\//.test(rel);
    const isTestFile = rel.includes('/__tests__/') || rel.endsWith('.test.ts') || rel.endsWith('.spec.ts');
    const isSensitive =
      /^apps\/[^/]+\/src\/app\/api\//.test(rel) ||
      rel.startsWith('infra/') ||
      rel.startsWith('packages/core/src/');
    const isClientComponentDir = /^apps\/[^/]+\/src\/components\//.test(rel);

    lines.forEach((line, idx) => {
      const loc = `${rel}:${idx + 1}`;

      if (LIVE_SECRET_RE.test(line)) {
        violations.push(`[SECRET] ${loc}: potential live secret detected`);
      }
      if (isSensitive && !isTestFile && /\b(?:TODO|FIXME)\b/.test(line)) {
        violations.push(`[NO-TODO] ${loc}: TODO/FIXME prohibited in sensitive security/API/infra code`);
      }
      if (isAppOrPkg && !isTestFile && line.includes('dangerouslySetInnerHTML')) {
        violations.push(`[XSS/CSP] ${loc}: dangerouslySetInnerHTML prohibited`);
      }
      if (isAppOrPkg && !isTestFile && line.includes('images.unsplash.com')) {
        violations.push(`[ASSET] ${loc}: external images.unsplash.com hotlink prohibited`);
      }
      if (isRuntimeSrc && !isTestFile && /\bconsole\.log\s*\(/.test(line)) {
        violations.push(`[LOG] ${loc}: console.log prohibited in runtime code (use PII-safe logEvent)`);
      }
      if (isClientComponentDir && line.includes('SUPABASE_SERVICE_ROLE_KEY')) {
        violations.push(`[LEAST-PRIVILEGE] ${loc}: service role key referenced inside UI component`);
      }
    });
  }

  if (violations.length > 0) {
    console.error(`HYGIENE GATE FAILED (${violations.length} violation(s)):`);
    for (const v of violations) {
      console.error('  -', v);
    }
    process.exit(1);
  }

  console.info(`OK: Verified ${files.length} source/infra files across all 6 hygiene & security rules.`);
}

main();
