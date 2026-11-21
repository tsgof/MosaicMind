import type { DocumentSession } from './documentSession';

// A pending form is not authoritative content. Prevent navigation/recovery/
// normal window close from discarding it; the user must apply or discard first.
const pending = new WeakMap<DocumentSession, Map<object, { message: string; mode: boolean; composing: boolean }>>();
export function holdDocumentEdit(session: DocumentSession, message: string, options?: { mode?: boolean; composing?: boolean }) {
  const key = {}, entries = pending.get(session) ?? new Map<object, { message: string; mode: boolean; composing: boolean }>();
  pending.set(session, entries); entries.set(key, { message, mode: !!options?.mode, composing: !!options?.composing });
  return () => { entries.delete(key); if (!entries.size) pending.delete(session); };
}
export function pendingDocumentEdit(session: DocumentSession | null, scope: 'document' | 'mode' = 'document') {
  return session ? [...(pending.get(session)?.values() ?? [])].filter(entry => scope === 'document' || entry.mode).map(entry => entry.message).join('\n') : '';
}

export function pendingDocumentComposition(session: DocumentSession | null) {
  return !!session && [...(pending.get(session)?.values() ?? [])].some(entry => entry.composing);
}
