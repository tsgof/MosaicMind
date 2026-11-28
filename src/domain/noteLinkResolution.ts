export interface NoteLinkCandidate {
  id: string;
  projectId: string | null;
  title: string;
  deletedAt: string | null;
}

export type NoteLinkResolution =
  | { kind: 'resolved'; noteId: string }
  | { kind: 'ambiguous'; noteIds: string[] }
  | { kind: 'missing' }
  | { kind: 'stale_binding' };

/** The caller supplies a permission-filtered catalogue. A stale binding
 * never falls back to a different note with the old title. */
export function createNoteLinkResolver(projectId: string, candidates: readonly NoteLinkCandidate[]) {
  const byId = new Set<string>();
  const byTitle = new Map<string, Set<string>>();
  for (const note of candidates) {
    if (note.projectId !== projectId || note.deletedAt !== null) continue;
    byId.add(note.id);
    const title = note.title.trim().normalize('NFC');
    const matches = byTitle.get(title) ?? new Set<string>();
    matches.add(note.id);
    byTitle.set(title, matches);
  }

  return (target: string, boundNoteId?: string): NoteLinkResolution => {
    if (boundNoteId !== undefined) {
      return byId.has(boundNoteId) ? { kind: 'resolved', noteId: boundNoteId } : { kind: 'stale_binding' };
    }
    const matches = byTitle.get(target.trim().normalize('NFC'));
    if (!matches?.size) return { kind: 'missing' };
    if (matches.size > 1) return { kind: 'ambiguous', noteIds: [...matches].sort() };
    for (const noteId of matches) return { kind: 'resolved', noteId };
    return { kind: 'missing' };
  };
}
