import { NextResponse, type NextRequest } from 'next/server';
import {
  buildOrderAnonymizationPatch,
  isValidDeleteConfirmationPhrase,
  logEvent,
  sanitizeContentJsonForDeletion,
} from '@webzy/core';
import { guardMutationRequest } from '../../../../../../../infra/security/requestGuard';
import { getAuthSessionState, writeAuditLog } from '../../../../../../../infra/supabase/auth';
import { getSupabaseEnv } from '../../../../../../../infra/supabase/env';
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from '../../../../../../../infra/supabase/server';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'privacy_delete_account',
      maxHits: 3,
      windowSeconds: 3600,
    });
    if (guard) return guard;

    if (!getSupabaseEnv().adminConfigured) {
      return NextResponse.json(
        { error: 'Account service is not configured yet.' },
        { status: 503 },
      );
    }

    const session = await getAuthSessionState();
    if (!session.user) {
      return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });
    }

    if (session.profile?.role === 'admin') {
      return NextResponse.json(
        { error: 'Admin accounts cannot be self-deleted here for platform safety.' },
        { status: 403 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as { confirmText?: unknown };
    if (!isValidDeleteConfirmationPhrase(body.confirmText)) {
      return NextResponse.json(
        { error: 'Please type DELETE MY ACCOUNT exactly to confirm account deletion.' },
        { status: 400 },
      );
    }

    const admin = createSupabaseAdminClient();
    const userId = session.user.id;
    const nowIso = new Date().toISOString();
    const avatarKey =
      typeof session.user.user_metadata?.avatar_storage_key === 'string'
        ? session.user.user_metadata.avatar_storage_key
        : null;

    // 1. Collect all storage objects owned via user_id, drafts, sites, or avatar
    const [{ data: userDrafts }, { data: userSites }, { data: directAssets }] = await Promise.all([
      admin.from('drafts').select('id, content_json').eq('user_id', userId),
      admin.from('sites').select('id, content_json').eq('user_id', userId),
      admin.from('assets').select('id, storage_key').eq('user_id', userId).is('deleted_at', null),
    ]);

    const draftIds = (userDrafts || []).map((d) => d.id).filter(Boolean);
    const siteIds = (userSites || []).map((s) => s.id).filter(Boolean);
    const assetMap = new Map<string, string | null>();
    for (const row of directAssets || []) {
      assetMap.set(row.id, row.storage_key ?? null);
    }
    for (let i = 0; i < draftIds.length; i += 100) {
      const { data: dAssets } = await admin
        .from('assets')
        .select('id, storage_key')
        .in('draft_id', draftIds.slice(i, i + 100))
        .is('deleted_at', null);
      for (const row of dAssets || []) assetMap.set(row.id, row.storage_key ?? null);
    }
    for (let i = 0; i < siteIds.length; i += 100) {
      const { data: sAssets } = await admin
        .from('assets')
        .select('id, storage_key')
        .in('site_id', siteIds.slice(i, i + 100))
        .is('deleted_at', null);
      for (const row of sAssets || []) assetMap.set(row.id, row.storage_key ?? null);
    }

    const storageKeys = Array.from(assetMap.values()).filter((k): k is string => Boolean(k));
    if (avatarKey) storageKeys.push(avatarKey);

    for (let i = 0; i < storageKeys.length; i += 50) {
      const { error: removeErr } = await admin.storage
        .from('webzy-media')
        .remove(storageKeys.slice(i, i + 50));
      if (removeErr) {
        logEvent('error', 'web.privacy.delete_storage_failed', {
          userId,
          reason: removeErr.message.slice(0, 100),
        });
        return NextResponse.json(
          { error: 'Unable to delete all uploaded media files right now. Please retry.' },
          { status: 500 },
        );
      }
    }

    // 2. Soft-delete and wipe PII from assets, sites, and drafts
    const assetIds = Array.from(assetMap.keys());
    for (let i = 0; i < assetIds.length; i += 100) {
      await admin
        .from('assets')
        .update({ status: 'deleted', deleted_at: nowIso, user_id: null })
        .in('id', assetIds.slice(i, i + 100));
    }

    for (const s of userSites || []) {
      await admin
        .from('sites')
        .update({
          status: 'removed',
          hidden: true,
          deleted_at: nowIso,
          pin_hash: null,
          user_id: null,
          content_json: sanitizeContentJsonForDeletion(s.content_json),
        })
        .eq('id', s.id);
    }

    for (const d of userDrafts || []) {
      await admin
        .from('drafts')
        .update({
          deleted_at: nowIso,
          user_id: null,
          content_json: sanitizeContentJsonForDeletion(d.content_json),
        })
        .eq('id', d.id);
    }

    // 3. Anonymize financial ledger (DEC-008: preserve tax/GST/Razorpay dispute record cleanly)
    const anonPatch = buildOrderAnonymizationPatch(userId);
    await admin.from('orders').update(anonPatch).eq('user_id', userId);

    // 4. Write PII-free audit log before deleting profile and auth record
    await writeAuditLog({
      actorId: userId,
      action: 'privacy.account_deleted',
      entity: 'profiles',
      entityId: userId,
      meta: {
        assetsPurged: assetIds.length + (avatarKey ? 1 : 0),
        sitesRemoved: siteIds.length,
        draftsDeleted: draftIds.length,
      },
    });

    await admin.from('consent_records').update({ user_id: null }).eq('user_id', userId);
    await admin.from('profiles').delete().eq('id', userId);

    const { error: deleteUserErr } = await admin.auth.admin.deleteUser(userId);
    if (deleteUserErr) {
      logEvent('error', 'web.privacy.delete_auth_user_failed', {
        userId,
        reason: deleteUserErr.message.slice(0, 120),
      });
      return NextResponse.json(
        { error: 'Account data was scrubbed, but final auth removal hit a delay. Contact support.' },
        { status: 500 },
      );
    }

    try {
      const supabaseServer = await createSupabaseServerClient();
      await supabaseServer.auth.signOut();
    } catch {
      // Cookie sign-out best-effort after auth deletion
    }

    logEvent('info', 'web.privacy.account_deleted', { userId });

    return NextResponse.json({
      ok: true,
      message: 'Your Webzy account, drafts, and uploaded photos have been permanently removed.',
    });
  } catch (err) {
    logEvent('error', 'web.privacy.delete_account_exception', {
      message: err instanceof Error ? err.message.slice(0, 120) : 'unknown',
    });
    return NextResponse.json(
      { error: 'Unable to delete account right now. Please retry.' },
      { status: 500 },
    );
  }
}
