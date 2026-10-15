import type { ExplorerEntity, ExplorerRelation } from './explorer';

export function projectMindmapTreeRelations(rootId: string, entities: ExplorerEntity[], relations: ExplorerRelation[]): ExplorerRelation[] {
  const entityIds = new Set(entities.map(entity => entity.id));
  const children = new Map<string, ExplorerRelation[]>();
  relations
    .filter(relation => relation.hierarchy && entityIds.has(relation.sourceEntityId) && entityIds.has(relation.targetEntityId))
    .sort((a, b) => a.id.localeCompare(b.id))
    .forEach(relation => children.set(relation.sourceEntityId, [...(children.get(relation.sourceEntityId) ?? []), relation]));

  const visited = new Set([rootId]);
  const accepted: ExplorerRelation[] = [];
  const walk = (id: string) => {
    for (const relation of children.get(id) ?? []) {
      if (visited.has(relation.targetEntityId)) continue;
      visited.add(relation.targetEntityId);
      accepted.push(relation);
      walk(relation.targetEntityId);
    }
  };
  walk(rootId);
  return accepted;
}
