'use client';

import React, { useState } from 'react';
import { sanitizeRedirectPath } from '@webzy/core';
import { getSupabaseBrowserClient } from '../../../../../infra/supabase/browser';

interface GoogleOAuthButtonProps {
  supabaseConfigured: boolean;
  nextPath: string;
  draftToken?: string;
  disabled?: boolean;
  onError?: (message: string) => void;
}

export function GoogleOAuthButton({
  supabaseConfigured,
  nextPath,
  draftToken,
  disabled = false,
  onError,
}: GoogleOAuthButtonProps) {
  const [loading, setLoading] = useState(false);

  async function handleGoogleLogin() {
    if (!supabaseConfigured) {
      onError?.('Authentication keys are not configured in this environment.');
      return;
    }

    setLoading(true);
    try {
      if (draftToken) {
        const secureAttr = window.location.protocol === 'https:' ? '; Secure' : '';
        document.cookie = `webzy_pending_draft=${encodeURIComponent(draftToken)}; path=/; max-age=3600; SameSite=Lax${secureAttr}`;
      }

      const safeNext = sanitizeRedirectPath(nextPath, '/orders');
      const supabase = getSupabaseBrowserClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        const lower = (error.message || '').toLowerCase();
        if (lower.includes('unsupported provider') || lower.includes('not enabled')) {
          onError?.(
            'Google Sign-In is being activated right now. Please sign in with Email & Password or Magic Link below.',
          );
        } else {
          onError?.(error.message || 'Could not start Google Sign-In right now.');
        }
        setLoading(false);
      }
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Unable to start Google Sign-In.');
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleGoogleLogin}
      disabled={disabled || loading || !supabaseConfigured}
      className="btn-spring inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-full border border-webzy-tint bg-white px-5 text-xs font-bold text-webzy-ink shadow-2xs transition hover:border-webzy-ink/30 hover:bg-webzy-surface/40 disabled:opacity-50"
    >
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
        />
      </svg>
      <span>{loading ? 'Connecting to Google...' : 'Continue with Google'}</span>
    </button>
  );
}
