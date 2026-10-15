import { describe, expect, it } from 'vitest';
import type { ExplorerEntity, ExplorerRelation } from './explorer';
import { projectMindmapTreeRelations } from './explorerLayout';

const stamp = '2026-10-14T00:00:00.000Z';
const entity = (id: string): ExplorerEntity => ({ id, projectId: null, name: id, kind: '概念', description: null, aliases: [], revision: 1, createdAt: stamp, updatedAt: stamp, deletedAt: null });
const relation = (id: string, sourceEntityId: string, targetEntityId: string): ExplorerRelation => ({ id, projectId: null, sourceEntityId, targetEntityId, kind: '层级', confidence: null, hierarchy: true, aiInferred: false, confirmation: 'confirmed', evidenceIds: [], revision: 1, createdAt: stamp, updatedAt: stamp, deletedAt: null });

describe('mindmap tree projection', () => {
  it('folds cycles and multiple parents while sharing the original relation records', () => {
    const relations = [relation('a', 'root', 'left'), relation('b', 'root', 'right'), relation('c', 'left', 'leaf'), relation('d', 'right', 'leaf'), relation('e', 'leaf', 'root')];
    const projected = projectMindmapTreeRelations('root', ['root', 'left', 'right', 'leaf'].map(entity), relations);
    expect(projected.map(item => item.id)).toEqual(['a', 'c', 'b']);
    expect(projected.every(item => relations.includes(item))).toBe(true);
    expect(projectMindmapTreeRelations('other', ['root', 'left', 'right', 'leaf'].map(entity), relations)).toEqual([]);
  });
});
