import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import './markdownOpen.css';

const offerSchema = z.strictObject({ id: z.string().regex(/^\d{1,20}$/u), name: z.string().min(1).max(260) }).nullable();

export function MarkdownOpenNotice({ disabled, preflight, original, externalBusy }: { disabled: boolean; preflight(id: string): Promise<void>; original(id: string): Promise<void>; externalBusy: boolean }) {
  const [offer, setOffer] = useState<z.infer<typeof offerSchema>>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  const invalidate = useCallback(() => { sequence.current++; }, []);
  const load = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const next = offerSchema.parse(await invoke('markdown_open_offer'));
      if (request === sequence.current) setOffer(next);
    } catch { /* Native host may be unavailable during startup or close. */ }
  }, []);
  useEffect(() => {
    if (!isTauri()) return;
    let live = true;
    const refresh = () => { if (live) void load(); };
    const subscription = listen('markdown-open-offers-changed', refresh);
    // Subscribe before snapshotting so warm activations cannot fall between them.
    void subscription.then(refresh, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      live = false;
      invalidate();
      window.removeEventListener('focus', refresh);
      void subscription.then(unlisten => unlisten(), () => undefined);
    };
  }, [invalidate, load]);
  if (!offer) return null;
  const act = async (action: 'preflight' | 'dismiss' | 'original') => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (action === 'preflight') await preflight(offer.id);
      else if (action === 'original') await original(offer.id);
      else await invoke('dismiss_markdown_open_offer', { id: offer.id });
    } catch (failure) {
      setError(typeof failure === 'string' ? failure : failure instanceof Error ? failure.message : '文件打开请求不可用。');
    } finally { await load(); setBusy(false); }
  };
  return <aside className="markdown-open-notice" aria-label="Windows Markdown 打开请求">
    <VectorCopy as="span" role="status">Windows 请求打开：<bdi>{offer.name.replace(/[\p{Cc}\p{Cf}]/gu, '�')}</bdi></VectorCopy>
    <VectorButton type="button" disabled={disabled || busy} onClick={() => void act('preflight')}>读取并预检</VectorButton>
    <VectorButton type="button" disabled={externalBusy || disabled || busy} onClick={() => void act('original')}>编辑原文件</VectorButton>
    <VectorButton type="button" disabled={busy} onClick={() => void act('dismiss')}>忽略请求</VectorButton>
    {error && <VectorCopy as="span" role="alert">{error}</VectorCopy>}
  </aside>;
}
