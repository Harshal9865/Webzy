import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import {
  type AiDraftTone,
  buildSafeAiDraftPrompt,
  detectScamPatterns,
  getFallbackAiDraft,
  getWebzyPublicConfig,
  logEvent,
  parseLanguageCode,
  sanitizeAiReceiverName,
  toCoreLanguageCode,
} from '@webzy/core';
import { getThemeById } from '@webzy/themes';
import { guardMutationRequest } from '../../../../../../../infra/security/requestGuard';
import { getAuthSessionState } from '../../../../../../../infra/supabase/auth';
import { getSupabaseEnv } from '../../../../../../../infra/supabase/env';
import { consumeRateLimit } from '../../../../../../../infra/supabase/rateLimit';
import { createSupabaseAdminClient } from '../../../../../../../infra/supabase/server';

const VALID_TONES = new Set<AiDraftTone>(['cute', 'emotional', 'funny', 'formal']);
const MAX_AI_GENERATIONS_PER_DRAFT = 5;
const GEMINI_MODEL_ID = 'gemini-3.5-flash-lite';
const DEFAULT_GLOBAL_DAILY_AI_LIMIT = 500;

function getGlobalDailyAiLimit(): number {
  const raw = Number.parseInt(process.env.AI_DRAFT_DAILY_GLOBAL_LIMIT || '', 10);
  if (Number.isFinite(raw) && raw >= 10 && raw <= 50000) return raw;
  return DEFAULT_GLOBAL_DAILY_AI_LIMIT;
}

async function generateWithGemini(params: {
  occasion: string;
  tone: AiDraftTone;
  language: 'hinglish' | 'hi' | 'en';
  receiverName: string;
  maxLength: number;
}): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);

  try {
    const { systemInstruction, userPrompt } = buildSafeAiDraftPrompt(params);

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL_ID}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { maxOutputTokens: 160 },
        }),
        signal: controller.signal,
      },
    );

    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
    if (!raw || raw.length < 15) return null;

    const cleaned = raw.replace(/^["'`]+|["'`]+$/g, '').trim().slice(0, params.maxLength);
    if (!detectScamPatterns(cleaned).allowed) return null;
    if (params.language === 'hi' && !/[\u0900-\u097F]/.test(cleaned)) return null;

    return cleaned;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await guardMutationRequest(request, {
      bucket: 'ai_draft',
      maxHits: 15,
      windowSeconds: 3600,
    });
    if (guard) return guard;

    const body = (await request.json().catch(() => ({}))) as {
      themeId?: unknown;
      draftToken?: unknown;
      tone?: unknown;
      language?: unknown;
      receiverName?: unknown;
    };

    const config = getWebzyPublicConfig();
    const theme = getThemeById(typeof body.themeId === 'string' ? body.themeId : '', {
      includeMaanJao: config.flags.maanJaoTheme,
    });
    const occasion = theme?.occasion ?? 'birthday';
    const tone: AiDraftTone =
      typeof body.tone === 'string' && VALID_TONES.has(body.tone as AiDraftTone)
        ? (body.tone as AiDraftTone)
        : 'cute';
    const language = parseLanguageCode(typeof body.language === 'string' ? body.language : undefined);
    const safeReceiver = sanitizeAiReceiverName(body.receiverName);
    const maxLen =
      theme?.fields.find((f) => f.key === 'message')?.max ?? 280;

    let remainingCredits = MAX_AI_GENERATIONS_PER_DRAFT;
    const rawDraftToken = typeof body.draftToken === 'string' ? body.draftToken.trim() : '';
    const hasDraftTokenFormat = /^[A-Za-z0-9_-]{24,128}$/.test(rawDraftToken);

    if (rawDraftToken && !hasDraftTokenFormat) {
      return NextResponse.json({ error: 'Invalid draft token format.' }, { status: 400 });
    }

    if (getSupabaseEnv().adminConfigured) {
      let authorizedViaDraft = false;

      if (hasDraftTokenFormat) {
        const admin = createSupabaseAdminClient();
        const tokenHash = crypto.createHash('sha256').update(rawDraftToken).digest('hex');
        const { data: draft } = await admin
          .from('drafts')
          .select('id, ai_generations_used')
          .eq('draft_token_hash', tokenHash)
          .is('deleted_at', null)
          .maybeSingle();

        if (!draft) {
          return NextResponse.json(
            { error: 'Draft session not found or expired.' },
            { status: 404 },
          );
        }

        const used = draft.ai_generations_used ?? 0;
        if (used >= MAX_AI_GENERATIONS_PER_DRAFT) {
          return NextResponse.json(
            {
              error: 'You have used all 5 AI suggestions for this draft. Feel free to edit directly!',
              remainingCredits: 0,
            },
            { status: 429 },
          );
        }

        await admin
          .from('drafts')
          .update({ ai_generations_used: used + 1 })
          .eq('id', draft.id);
        remainingCredits = MAX_AI_GENERATIONS_PER_DRAFT - (used + 1);
        authorizedViaDraft = true;
      }

      if (!authorizedViaDraft) {
        const session = await getAuthSessionState();
        if (!session.user) {
          return NextResponse.json(
            { error: 'Please sign in or save your draft first to use AI suggestions.' },
            { status: 401 },
          );
        }
        const userRl = await consumeRateLimit({
          key: `ai_draft_user:${session.user.id}`,
          maxHits: MAX_AI_GENERATIONS_PER_DRAFT * 2,
          windowSeconds: 3600,
        });
        if (!userRl.allowed) {
          return NextResponse.json(
            {
              error: 'AI suggestion limit reached for now. Please type your message directly or try again shortly.',
              retryAfterSeconds: userRl.retryAfterSeconds,
              retryable: true,
            },
            { status: 429 },
          );
        }
      }
    }

    const coreLanguage = toCoreLanguageCode(language);
    let allowModelCall = true;
    if (getSupabaseEnv().adminConfigured && process.env.GEMINI_API_KEY?.trim()) {
      const utcDay = new Date().toISOString().slice(0, 10);
      const dailyBudget = await consumeRateLimit({
        key: `ai_draft_global_daily:${utcDay}`,
        maxHits: getGlobalDailyAiLimit(),
        windowSeconds: 86400,
      });
      if (!dailyBudget.allowed) {
        allowModelCall = false;
        logEvent('warn', 'web.ai_draft.daily_circuit_breaker_triggered', {
          utcDay,
          limit: getGlobalDailyAiLimit(),
        });
      }
    }

    const geminiText = allowModelCall
      ? await generateWithGemini({
          occasion,
          tone,
          language: coreLanguage,
          receiverName: safeReceiver,
          maxLength: maxLen,
        })
      : null;

    const message =
      geminiText ||
      getFallbackAiDraft({
        occasion,
        tone,
        language: coreLanguage,
        receiverName: safeReceiver,
        maxLength: maxLen,
      });

    logEvent('info', 'web.ai_draft.generated', {
      occasion,
      tone,
      language,
      model: geminiText ? GEMINI_MODEL_ID : 'fallback',
      source: geminiText ? 'gemini' : 'fallback',
    });

    return NextResponse.json({
      message,
      aiAssisted: true,
      source: geminiText ? 'gemini' : 'fallback',
      tone,
      language,
      remainingCredits,
    });
  } catch (err) {
    logEvent('error', 'web.ai_draft.exception', {
      message: err instanceof Error ? err.message.slice(0, 120) : 'unknown',
    });
    return NextResponse.json(
      { error: 'Unable to draft right now. Please type your message directly.', retryable: true },
      { status: 500 },
    );
  }
}
