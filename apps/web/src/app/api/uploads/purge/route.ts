import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { logEvent } from '@webzy/core';
import { extractClientIp, guardMutationRequest } from '../../../../../../../infra/security/requestGuard';
import { getAuthSessionState } from '../../../../../../../infra/supabase/auth';
import { getSupabaseEnv } from '../../../../../../../infra/supabase/env';
import { createSupabaseAdminClient } from '../../../../../../../infra/supabase/server';

type SupabaseAdmin = ReturnType<typeof createSupabaseAdminClient>;

async function removeStorageObjects(
  admin: SupabaseAdmin,
  keys: string[],
  context: Record<string, string>,
): Promise<void> {
  if (keys.length === 0) return;
  try {
    const { error } = await admin.storage.from('webzy-media').remove(keys);
    if (error) {
      logEvent('warn', 'web.uploads.purge_storage_failed', {
        ...context,
        reason: error.message.slice(0, 100),
      });
    }
  } catch (err) {
    logEvent('warn', 'web.uploads.purge_storage_failed', {
      ...context,
      message: err instanceof Error ? err.message.slice(0, 100) : 'unknown',
    });
  }
}

export async function POST(request: NextRequest | Request) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'upload_purge',
      maxHits: 20,
      windowSeconds: 60,
    });
    if (guard) return guard;

    if (!getSupabaseEnv().adminConfigured) {
      return NextResponse.json({ error: 'Database not configured.' }, { status: 503 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      siteId?: string;
      draftToken?: string;
    };

    const siteId = typeof body.siteId === 'string' ? body.siteId.trim() : '';
    const draftToken = typeof body.draftToken === 'string' ? body.draftToken.trim() : '';

    if (!siteId && !draftToken) {
      return NextResponse.json({ error: 'Provide siteId or draftToken to purge photos.' }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const storageKeysToDelete: string[] = [];
    const assetIdsToDelete: string[] = [];

    if (siteId) {
      const session = await getAuthSessionState();
      if (!session.user) {
        return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });
      }
      if (session.profile?.is_banned) {
        return NextResponse.json({ error: 'Account restricted.' }, { status: 403 });
      }

      const { data: site } = await admin
        .from('sites')
        .select('id, user_id, order_id, content_json')
        .eq('id', siteId)
        .eq('user_id', session.user.id)
        .is('deleted_at', null)
        .maybeSingle();

      if (!site) {
        return NextResponse.json({ error: 'Site not found or access denied.' }, { status: 404 });
      }

      // Query assets attached to this site
      const { data: assets } = await admin
        .from('assets')
        .select('id, storage_key')
        .eq('site_id', site.id)
        .is('deleted_at', null);

      if (assets && assets.length > 0) {
        for (const a of assets) {
          if (a.storage_key) storageKeysToDelete.push(a.storage_key);
          assetIdsToDelete.push(a.id);
        }
      }

      // Execute storage file deletion
      await removeStorageObjects(admin, storageKeysToDelete, { siteId: site.id });

      // Mark assets as deleted in DB (matches assets.status CHECK constraint)
      const nowIso = new Date().toISOString();
      if (assetIdsToDelete.length > 0) {
        const { error: assetUpdateErr } = await admin
          .from('assets')
          .update({ status: 'deleted', deleted_at: nowIso })
          .in('id', assetIdsToDelete);

        if (assetUpdateErr) {
          logEvent('error', 'web.uploads.purge_assets_db_failed', {
            siteId: site.id,
            dbCode: assetUpdateErr.code || 'unknown',
          });
          return NextResponse.json(
            { error: 'Unable to update purged photo records right now. Please retry.' },
            { status: 500 },
          );
        }
      }

      // Sanitize site content_json so photo URLs are removed
      const currentContent = (site.content_json as Record<string, unknown>) || {};
      const updatedContent: Record<string, unknown> = { ...currentContent, photos: [] };
      if (
        currentContent.weddingData &&
        typeof currentContent.weddingData === 'object' &&
        !Array.isArray(currentContent.weddingData)
      ) {
        updatedContent.weddingData = {
          ...(currentContent.weddingData as Record<string, unknown>),
          gallery: [],
        };
      }
      const { error: siteUpdateErr } = await admin
        .from('sites')
        .update({ content_json: updatedContent })
        .eq('id', site.id);

      if (siteUpdateErr) {
        logEvent('error', 'web.uploads.purge_site_update_failed', {
          siteId: site.id,
          dbCode: siteUpdateErr.code || 'unknown',
        });
        return NextResponse.json(
          { error: 'Unable to clear photo references from page. Please retry.' },
          { status: 500 },
        );
      }

      // Log DPDP right to erasure in consent_log
      try {
        const { error: consentErr } = await admin.from('consent_log').insert({
          user_id: session.user.id,
          order_id: site.order_id ?? null,
          policy: 'dpdp_erasure_photos',
          version: '1.0',
          ip: extractClientIp(request),
          user_agent: (request.headers.get('user-agent') || '').slice(0, 255),
        });
        if (consentErr) {
          logEvent('warn', 'web.uploads.purge_consent_log_failed', {
            siteId: site.id,
            dbCode: consentErr.code || 'unknown',
            message: consentErr.message.slice(0, 100),
          });
        }
      } catch (consentEx) {
        logEvent('warn', 'web.uploads.purge_consent_log_failed', {
          siteId: site.id,
          message: consentEx instanceof Error ? consentEx.message.slice(0, 100) : 'unknown',
        });
      }

      logEvent('info', 'web.uploads.purged_by_user', {
        userId: session.user.id,
        siteId: site.id,
        count: assetIdsToDelete.length,
      });

      return NextResponse.json({
        ok: true,
        purgedCount: assetIdsToDelete.length,
        message: 'All photos permanently purged from cloud storage.',
      });
    }

    if (draftToken && /^[A-Za-z0-9_-]{24,128}$/.test(draftToken)) {
      const tokenHash = crypto.createHash('sha256').update(draftToken).digest('hex');
      const { data: draft } = await admin
        .from('drafts')
        .select('id, user_id')
        .eq('draft_token_hash', tokenHash)
        .is('deleted_at', null)
        .maybeSingle();

      if (!draft) {
        return NextResponse.json({ error: 'Draft not found.' }, { status: 404 });
      }

      if (draft.user_id) {
        const session = await getAuthSessionState();
        if (session.user?.id !== draft.user_id) {
          return NextResponse.json(
            { error: 'Please sign in with the account that created this draft.' },
            { status: 403 },
          );
        }
        if (session.profile?.is_banned) {
          return NextResponse.json({ error: 'Account restricted.' }, { status: 403 });
        }
      }

      const { data: assets } = await admin
        .from('assets')
        .select('id, storage_key')
        .eq('draft_id', draft.id)
        .is('site_id', null)
        .is('deleted_at', null);

      if (assets && assets.length > 0) {
        for (const a of assets) {
          if (a.storage_key) storageKeysToDelete.push(a.storage_key);
          assetIdsToDelete.push(a.id);
        }
      }

      await removeStorageObjects(admin, storageKeysToDelete, { draftId: draft.id });

      const nowIso = new Date().toISOString();
      if (assetIdsToDelete.length > 0) {
        const { error: assetUpdateErr } = await admin
          .from('assets')
          .update({ status: 'deleted', deleted_at: nowIso })
          .in('id', assetIdsToDelete)
          .is('site_id', null);

        if (assetUpdateErr) {
          logEvent('error', 'web.uploads.purge_draft_assets_db_failed', {
            draftId: draft.id,
            dbCode: assetUpdateErr.code || 'unknown',
          });
          return NextResponse.json(
            { error: 'Unable to update purged draft photo records right now. Please retry.' },
            { status: 500 },
          );
        }
      }

      return NextResponse.json({
        ok: true,
        purgedCount: assetIdsToDelete.length,
        message: 'Draft photos purged successfully.',
      });
    }

    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  } catch (err) {
    logEvent('warn', 'web.uploads.purge_error', {
      message: err instanceof Error ? err.message.slice(0, 100) : 'unknown',
    });
    return NextResponse.json({ error: 'Unable to purge photos right now.' }, { status: 500 });
  }
}
