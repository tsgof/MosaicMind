import type { SqlClient } from './sqliteNoteRepository';
import * as graphQueries from './explorer/graphQueries';
import * as graphWrites from './explorer/graphWrites';
import * as timeline from './explorer/timeline';
import * as canvas from './explorer/canvas';
import * as history from './explorer/history';

/** Existing knowledge workspace API; SQL and receipt handling live with their respective operations. */
export class ExplorerRepository {
  constructor(private readonly db: SqlClient) {}

  listEntities(...args: ExplorerArgs<typeof graphQueries.listEntities>) {
    return graphQueries.listEntities(this.db, ...args);
  }

  getEntity(...args: ExplorerArgs<typeof graphQueries.getEntity>) {
    return graphQueries.getEntity(this.db, ...args);
  }

  listNeighborhood(...args: ExplorerArgs<typeof graphQueries.listNeighborhood>) {
    return graphQueries.listNeighborhood(this.db, ...args);
  }

  listEntityEvidence(...args: ExplorerArgs<typeof graphQueries.listEntityEvidence>) {
    return graphQueries.listEntityEvidence(this.db, ...args);
  }

  getEvidence(...args: ExplorerArgs<typeof graphQueries.getEvidence>) {
    return graphQueries.getEvidence(this.db, ...args);
  }

  listRelationEvidence(...args: ExplorerArgs<typeof graphQueries.listRelationEvidence>) {
    return graphQueries.listRelationEvidence(this.db, ...args);
  }

  listEntityRelations(...args: ExplorerArgs<typeof graphQueries.listEntityRelations>) {
    return graphQueries.listEntityRelations(this.db, ...args);
  }

  getRelation(...args: ExplorerArgs<typeof graphQueries.getRelation>) {
    return graphQueries.getRelation(this.db, ...args);
  }

  listEvidenceForSource(...args: ExplorerArgs<typeof graphQueries.listEvidenceForSource>) {
    return graphQueries.listEvidenceForSource(this.db, ...args);
  }

  listKnowledgeForSource(...args: ExplorerArgs<typeof graphQueries.listKnowledgeForSource>) {
    return graphQueries.listKnowledgeForSource(this.db, ...args);
  }

  createEntity(...args: ExplorerArgs<typeof graphWrites.createEntity>) {
    return graphWrites.createEntity(this.db, ...args);
  }

  createMindmapNode(...args: ExplorerArgs<typeof graphWrites.createMindmapNode>) {
    return graphWrites.createMindmapNode(this.db, ...args);
  }

  createMindmapSibling(...args: ExplorerArgs<typeof graphWrites.createMindmapSibling>) {
    return graphWrites.createMindmapSibling(this.db, ...args);
  }

  listMindmapLayouts(...args: ExplorerArgs<typeof graphWrites.listMindmapLayouts>) {
    return graphWrites.listMindmapLayouts(this.db, ...args);
  }

  saveMindmapLayouts(...args: ExplorerArgs<typeof graphWrites.saveMindmapLayouts>) {
    return graphWrites.saveMindmapLayouts(this.db, ...args);
  }

  renameEntity(...args: ExplorerArgs<typeof graphWrites.renameEntity>) {
    return graphWrites.renameEntity(this.db, ...args);
  }

  deleteEntity(...args: ExplorerArgs<typeof graphWrites.deleteEntity>) {
    return graphWrites.deleteEntity(this.db, ...args);
  }

  createRelation(...args: ExplorerArgs<typeof graphWrites.createRelation>) {
    return graphWrites.createRelation(this.db, ...args);
  }

  deleteRelation(...args: ExplorerArgs<typeof graphWrites.deleteRelation>) {
    return graphWrites.deleteRelation(this.db, ...args);
  }

  createTimelineEvent(...args: ExplorerArgs<typeof timeline.createTimelineEvent>) {
    return timeline.createTimelineEvent(this.db, ...args);
  }

  listTimelineEvents(...args: ExplorerArgs<typeof timeline.listTimelineEvents>) {
    return timeline.listTimelineEvents(this.db, ...args);
  }

  getTimelineEvent(...args: ExplorerArgs<typeof timeline.getTimelineEvent>) {
    return timeline.getTimelineEvent(this.db, ...args);
  }

  updateTimelineEventDate(...args: ExplorerArgs<typeof timeline.updateTimelineEventDate>) {
    return timeline.updateTimelineEventDate(this.db, ...args);
  }

  listCanvasSources(...args: ExplorerArgs<typeof canvas.listCanvasSources>) {
    return canvas.listCanvasSources(this.db, ...args);
  }

  createCanvas(...args: ExplorerArgs<typeof canvas.createCanvas>) {
    return canvas.createCanvas(this.db, ...args);
  }

  listCanvases(...args: ExplorerArgs<typeof canvas.listCanvases>) {
    return canvas.listCanvases(this.db, ...args);
  }

  createCanvasNode(...args: ExplorerArgs<typeof canvas.createCanvasNode>) {
    return canvas.createCanvasNode(this.db, ...args);
  }

  listCanvasNodes(...args: ExplorerArgs<typeof canvas.listCanvasNodes>) {
    return canvas.listCanvasNodes(this.db, ...args);
  }

  createCanvasEdge(...args: ExplorerArgs<typeof canvas.createCanvasEdge>) {
    return canvas.createCanvasEdge(this.db, ...args);
  }

  listCanvasEdges(...args: ExplorerArgs<typeof canvas.listCanvasEdges>) {
    return canvas.listCanvasEdges(this.db, ...args);
  }

  deleteCanvasNode(...args: ExplorerArgs<typeof canvas.deleteCanvasNode>) {
    return canvas.deleteCanvasNode(this.db, ...args);
  }

  deleteCanvasEdge(...args: ExplorerArgs<typeof canvas.deleteCanvasEdge>) {
    return canvas.deleteCanvasEdge(this.db, ...args);
  }

  restoreCanvasNode(...args: ExplorerArgs<typeof canvas.restoreCanvasNode>) {
    return canvas.restoreCanvasNode(this.db, ...args);
  }

  restoreCanvasEdge(...args: ExplorerArgs<typeof canvas.restoreCanvasEdge>) {
    return canvas.restoreCanvasEdge(this.db, ...args);
  }

  saveCanvasLayout(...args: ExplorerArgs<typeof canvas.saveCanvasLayout>) {
    return canvas.saveCanvasLayout(this.db, ...args);
  }

  listHistory(...args: ExplorerArgs<typeof history.listHistory>) {
    return history.listHistory(this.db, ...args);
  }

  applyHistory(...args: ExplorerArgs<typeof history.applyHistory>) {
    return history.applyHistory(this.db, ...args);
  }
}

type ExplorerArgs<F> = F extends (db: SqlClient, ...args: infer Args) => unknown ? Args : never;

export type { GraphFilters, NeighborhoodPage, NodeLayoutInput, RelationInput } from '../domain/explorer';
