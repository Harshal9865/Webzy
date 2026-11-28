'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { WeddingScroll, type WeddingInvitation, type WeddingLanguage } from '@webzy/themes';

interface PublicWeddingViewProps {
  initialData: WeddingInvitation;
  slug: string;
  guestName?: string | null;
  initialLang?: WeddingLanguage;
  trackOpenedSlug?: string;
}

export function PublicWeddingView({
  initialData,
  slug,
  guestName,
  initialLang,
  trackOpenedSlug,
}: PublicWeddingViewProps) {
  const [data, setData] = useState<WeddingInvitation>(() =>
    initialLang ? { ...initialData, language: initialLang } : initialData,
  );
  const openedSentRef = useRef(false);

  useEffect(() => {
    if (trackOpenedSlug) return;
    try {
      const saved = window.localStorage.getItem(`webzy_wedding_published_${slug}`);
      if (saved) {
        const parsed = JSON.parse(saved) as WeddingInvitation;
        if (parsed && parsed.brideName && parsed.groomName) {
          setData(initialLang ? { ...parsed, language: initialLang } : parsed);
        }
      }
    } catch {
      // Ignore storage read errors and keep initialData
    }
  }, [slug, initialLang, trackOpenedSlug]);

  const handleOpen = useCallback(() => {
    if (!trackOpenedSlug || openedSentRef.current) return;
    openedSentRef.current = true;
    void fetch(`/api/sites/${encodeURIComponent(trackOpenedSlug)}/opened`, {
      method: 'POST',
    }).catch(() => {});
  }, [trackOpenedSlug]);

  return (
    <WeddingScroll
      data={data}
      guestName={guestName}
      onOpen={trackOpenedSlug ? handleOpen : undefined}
    />
  );
}
