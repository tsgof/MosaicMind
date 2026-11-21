import { useEffect, useState } from 'react';
import type { ExplorerEntity, ExplorerEvidence, ExplorerRelation } from '../domain/explorer';
import type { Asset } from '../domain/library';
import type { ExplorerRepository } from '../repositories/explorerRepository';
import type { WorkspaceStore } from '../state/workspace';

/** Workbench object inspector; document source evidence loads in its own dialog. */
export function useObjectInspectorData({ explorer, projectId, selectedEntity, selectedRelation, selectedAsset, store }: {
  explorer: ExplorerRepository | undefined; projectId: string | null;
  selectedEntity: ExplorerEntity | null; selectedRelation: ExplorerRelation | null; selectedAsset: Asset | null;
  store: WorkspaceStore;
}) {
  const [inspectorData, setInspectorData] = useState<{ entities: ExplorerEntity[]; relations: ExplorerRelation[]; evidence: ExplorerEvidence[] }>({ entities: [], relations: [], evidence: [] });
  useEffect(() => {
    if (!explorer) { setInspectorData({ entities: [], relations: [], evidence: [] }); return; }
    let alive = true;
    void (async () => {
      try {
        if (selectedRelation) {
          const evidence = await explorer.listRelationEvidence(projectId, selectedRelation.id);
          if (alive) setInspectorData({ entities: selectedEntity ? [selectedEntity] : [], relations: [selectedRelation], evidence });
        } else if (selectedAsset) {
          const data = await explorer.listKnowledgeForSource(projectId, 'asset', selectedAsset.id);
          if (alive) setInspectorData(data);
        } else if (selectedEntity) {
          const [relations, evidence] = await Promise.all([explorer.listEntityRelations(projectId, selectedEntity.id), explorer.listEntityEvidence(projectId, selectedEntity.id)]);
          if (alive) setInspectorData({ entities: [selectedEntity], relations, evidence });
        } else setInspectorData({ entities: [], relations: [], evidence: [] });
      } catch (cause) {
        if (!alive) return;
        setInspectorData({ entities: [], relations: [], evidence: [] });
        if (cause instanceof Error) store.setState({ error: cause.message });
      }
    })();
    return () => { alive = false; };
  }, [explorer, projectId, selectedEntity, selectedRelation, selectedAsset, store]);

  return inspectorData;
}
