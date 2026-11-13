import type { DocumentSession } from './documentSession';

// A pending form is not authoritative content. Prevent navigation/recovery/
// normal window close from discarding it; the user must apply or discard first.
const pending = new WeakMap<DocumentSession, Map<object, string>>();
export function holdDocumentEdit(session: DocumentSession, message: string) {
  const key = {}, entries = pending.get(session) ?? new Map<object, string>();
  pending.set(session, entries); entries.set(key, message);
  return () => { entries.delete(key); if (!entries.size) pending.delete(session); };
}
export function pendingDocumentEdit(session: DocumentSession | null) {
  return session ? [...(pending.get(session)?.values() ?? [])].join('\n') : '';
}
