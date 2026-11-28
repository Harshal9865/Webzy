import { NextResponse, type NextRequest } from 'next/server';
import { logEvent } from '@webzy/core';
import { guardMutationRequest } from '../../../../../../../infra/security/requestGuard';
import { getAuthSessionState } from '../../../../../../../infra/supabase/auth';
import { getSupabaseEnv } from '../../../../../../../infra/supabase/env';
import { createSupabaseAdminClient } from '../../../../../../../infra/supabase/server';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'privacy_purge_photos',
      maxHits: 5,
      windowSeconds: 3600,
    });
    if (guard) return guard;

    if (!getSupabaseEnv().adminConfigured) {
      return NextResponse.json(
        { error: 'Storage service is not configured yet.' },
        { status: 503 },
      );
    }

    const session = await getAuthSessionState();
    if (!session.user) {
      return NextResponse.json(
        { error: 'Please sign in before purging uploaded photos.' },
        { status: 401 },
      );
    }
    if (session.profile?.is_banned) {
      return NextResponse.json(
        { error: 'This account is currently restricted.' },
        { status: 403 },
      );
    }

    const admin = createSupabaseAdminClient();
    const userId = session.user.id;
    const avatarKey =
      typeof session.user.user_metadata?.avatar_storage_key === 'string'
        ? session.user.user_metadata.avatar_storage_key
        : null;

    // Collect assets owned directly by user_id as well as assets attached to the user's drafts or sites
    const [{ data: userDrafts }, { data: userSites }] = await Promise.all([
      admin.from('drafts').select('id, content_json').eq('user_id', userId),
      admin.from('sites').select('id, content_json').eq('user_id', userId),
    ]);

    const draftIds = (userDrafts || []).map((d) => d.id).filter(Boolean);
    const siteIds = (userSites || []).map((s) => s.id).filter(Boolean);

    const assetMap = new Map<string, { id: string; storage_key: string | null }>();

    const { data: directAssets } = await admin
      .from('assets')
      .select('id, storage_key')
      .eq('user_id', userId)
      .is('deleted_at', null);

    for (const row of directAssets || []) {
      assetMap.set(row.id, row);
    }

    for (let i = 0; i < draftIds.length; i += 100) {
      const { data: draftAssets } = await admin
        .from('assets')
        .select('id, storage_key')
        .in('draft_id', draftIds.slice(i, i + 100))
        .is('deleted_at', null);

      for (const row of draftAssets || []) {
        assetMap.set(row.id, row);
      }
    }

    for (let i = 0; i < siteIds.length; i += 100) {
      const { data: siteAssets } = await admin
        .from('assets')
        .select('id, storage_key')
        .in('site_id', siteIds.slice(i, i + 100))
        .is('deleted_at', null);

      for (const row of siteAssets || []) {
        assetMap.set(row.id, row);
      }
    }

    const assetsToPurge = Array.from(assetMap.values());
    const storageKeys = assetsToPurge
      .map((a) => a.storage_key)
      .filter((key): key is string => Boolean(key));
    if (avatarKey) {
      storageKeys.push(avatarKey);
    }

    if (storageKeys.length > 0) {
      for (let i = 0; i < storageKeys.length; i += 50) {
        const batch = storageKeys.slice(i, i + 50);
        const { error: removeErr } = await admin.storage.from('webzy-media').remove(batch);
        if (removeErr) {
          logEvent('error', 'web.privacy.purge_storage_failed', {
            userId,
            reason: removeErr.message.slice(0, 100),
          });
          return NextResponse.json(
            { error: 'Unable to remove all stored photos right now. Please retry.' },
            { status: 500 },
          );
        }
      }
    }

    if (avatarKey) {
      await admin.auth.admin
        .updateUserById(userId, {
          user_metadata: {
            ...(session.user.user_metadata || {}),
            avatar_storage_key: null,
          },
        })
        .catch(() => {});
    }

    const assetIds = assetsToPurge.map((a) => a.id);
    const nowIso = new Date().toISOString();
    for (let i = 0; i < assetIds.length; i += 100) {
      const { error: updErr } = await admin
        .from('assets')
        .update({ status: 'deleted', deleted_at: nowIso })
        .in('id', assetIds.slice(i, i + 100));

      if (updErr) {
        logEvent('error', 'web.privacy.purge_photos_db_failed', {
          userId,
          dbCode: updErr.code || 'unknown',
        });
        return NextResponse.json(
          { error: 'Unable to complete photo purge right now. Please retry.' },
          { status: 500 },
        );
      }
    }

    // Scrub photo arrays from sites and drafts content_json so no stale URLs remain
    for (const s of userSites || []) {
      const cur = (s.content_json as Record<string, unknown>) || {};
      const next: Record<string, unknown> = { ...cur, photos: [] };
      if (cur.weddingData && typeof cur.weddingData === 'object') {
        next.weddingData = { ...(cur.weddingData as Record<string, unknown>), gallery: [] };
      }
      await admin.from('sites').update({ content_json: next }).eq('id', s.id);
    }
    for (const d of userDrafts || []) {
      const cur = (d.content_json as Record<string, unknown>) || {};
      const next: Record<string, unknown> = { ...cur, photos: [] };
      if (cur.weddingData && typeof cur.weddingData === 'object') {
        next.weddingData = { ...(cur.weddingData as Record<string, unknown>), gallery: [] };
      }
      await admin.from('drafts').update({ content_json: next }).eq('id', d.id);
    }

    const totalPurged = assetIds.length + (avatarKey ? 1 : 0);
    logEvent('info', 'web.privacy.photos_purged', {
      userId,
      purgedCount: totalPurged,
    });

    return NextResponse.json({
      ok: true,
      purgedCount: totalPurged,
    });
  } catch (err) {
    logEvent('error', 'web.privacy.purge_photos_exception', {
      message: err instanceof Error ? err.message.slice(0, 120) : 'unknown',
    });
    return NextResponse.json(
      { error: 'Could not complete vault purge right now. Please retry.' },
      { status: 500 },
    );
  }
}
