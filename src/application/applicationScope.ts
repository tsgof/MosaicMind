import type { MindmapWorkspace } from '../mindmap/workspace';
import type { NoteRepository } from '../repositories/noteRepository';
import type { Action } from './contracts';
import type { OperationRecord } from './operationRepository';

/** Created by the trusted local connection manager, never deserialized from a tool call. */
export interface Grant {
  clientId: string;
  /** Chosen only in trusted UI; never inferred from clientInfo/PID. */
  principalId?: string;
  generation?: string;
  projectId: string | null;
  objects: readonly string[] | 'all';
  actions: readonly Action[];
  mindmaps?: { objects: readonly string[] | 'all'; actions: readonly Action[] };
}

export function createApplicationScope(authorize: () => Grant | null, repository: NoteRepository, maps?: MindmapWorkspace) {
  const principal = () => authorize()?.principalId ?? authorize()?.clientId;
  const allowed = (projectId: string | null, action: Action, noteId?: string) => {
    const grant = authorize();
    return !!grant && grant.projectId === projectId && grant.actions.includes(action) &&
      (!noteId || grant.objects === 'all' || grant.objects.includes(noteId));
  };
  const mapAllowed = (projectId: string | null, action: Action, mapId?: string) => {
    const g = authorize(); return !!g && g.projectId === projectId && !!g.mindmaps?.actions.includes(action) &&
      (!mapId || g.mindmaps.objects === 'all' || g.mindmaps.objects.includes(mapId));
  };
  const visible = (r: OperationRecord, action: Action = 'read'): boolean => !(r.command === 'documents_export_source' && !(r.object?.kind === 'mindmap' ? mapAllowed(r.projectId, 'export', r.object.id) : allowed(r.projectId, 'export', r.noteId ?? undefined))) && (r.object?.kind === 'mindmap' ? r.principalId === principal() && mapAllowed(r.projectId, action, r.object.id) : r.principalId === principal() && allowed(r.projectId, action, r.noteId ?? undefined) &&
    (!r.result?.noteId || allowed(r.projectId, action, r.result.noteId)));
  const mapMetadata = async (mapId: string) => {
    if (maps?.repository.metadata) return maps.repository.metadata(mapId);
    const r = await maps?.repository.load(mapId);
    return r ? { projectId: r.document.projectId, deletedAt: r.deletedAt, revision: r.revision } : null;
  };
  const currentScope = async (r: OperationRecord) => {
    if (r.object?.kind === 'mindmap') {
      const m = await mapMetadata(r.object.id);
      return m ? !m.deletedAt && m.projectId === r.projectId : r.command === 'mindmaps_create' && r.result?.state !== 'committed';
    }
    for (const objectId of new Set([r.noteId, r.result?.noteId].filter((v): v is string => !!v))) {
      const current = await repository.find(objectId);
      if (current && (current.deletedAt || (current.projectId ?? null) !== r.projectId)) return false;
      if (!current && (r.command !== 'notes_create' || r.result?.state === 'committed')) return false;
    }
    return true;
  };
  return { authorize, principal, allowed, mapAllowed, visible, currentScope, mapMetadata };
}

export type ApplicationScope = ReturnType<typeof createApplicationScope>;
