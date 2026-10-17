import { useStore } from 'zustand';
import { FilePlus2, RotateCcw, Trash2 } from 'lucide-react';
import { displayTitle } from '../domain/notes';
import { contentPlainText } from '../services/prepareNote';
import type { WorkspaceStore } from '../state/workspace';
import type { ExplorerEntity, ExplorerRelation, ExplorerEvidence } from '../domain/explorer';

export function NoteInspector({ store, busy, inspectorData, selectEntity, selectRelation, onDelete }: {
  store: WorkspaceStore; busy: boolean;
  inspectorData: { entities: ExplorerEntity[]; relations: ExplorerRelation[]; evidence: ExplorerEvidence[] };
  selectEntity(entity: ExplorerEntity): void; selectRelation(relation: ExplorerRelation): void;
  onDelete(target: { id: string; revision: number; title: string }): void;
}) {
  const active = useStore(store, state => state.active);
  const draft = useStore(store, state => state.draft);
  const saveStatus = useStore(store, state => state.saveStatus);
  const editorInvalid = useStore(store, state => state.editorInvalid);
  if (!active || !draft) return null;
  const count = Array.from(contentPlainText(draft.content)).length;
  const statusText = { saved: '已保存在本机', dirty: '等待自动保存', saving: '正在保存', error: '保存失败' }[saveStatus];
  const formatDate = (date: string) => new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
  return (
              <>
                <div className="inspector-entity">
                  <div className="entity-icon">
                    <FilePlus2 size={16} />
                  </div>
                  <div>
                    <strong>{displayTitle(draft.title)}</strong>
                    <span>笔记 · 本地内容</span>
                  </div>
                </div>
                <section className="inspector-section">
                  <h3>属性</h3>
                  <dl className="metadata">
                    <div>
                      <dt>状态</dt>
                      <dd aria-live="polite">{active.deletedAt ? '在回收站' : statusText}</dd>
                    </div>
                    <div>
                      <dt>字符数</dt>
                      <dd>{count.toLocaleString('zh-CN')}</dd>
                    </div>
                    <div>
                      <dt>更新于</dt>
                      <dd>{formatDate(active.updatedAt)}</dd>
                    </div>
                    <div>
                      <dt>版本</dt>
                      <dd>{active.revision}</dd>
                    </div>
                  </dl>
                </section>
                <section className="inspector-section">
                  <h3>
                    关联知识 <small>{inspectorData.entities.length + inspectorData.relations.length}</small>
                  </h3>
                  {inspectorData.entities.map(entity => <button key={entity.id} type="button" className="inspector-link" onClick={() => selectEntity(entity)}>{entity.kind} · {entity.name}</button>)}
                  {inspectorData.relations.map(relation => <button key={relation.id} type="button" className="inspector-link" onClick={() => selectRelation(relation)}>{relation.kind} · {relation.confirmation} · {relation.confidence === null ? '置信度未知' : `${Math.round(relation.confidence * 100)}%`}</button>)}
                  {!inspectorData.entities.length && !inspectorData.relations.length && <p className="muted-copy">此笔记暂未关联已确认的实体、关系或证据。</p>}
                </section>
                <section className="inspector-section">
                  <h3>来源证据</h3>
                  {inspectorData.evidence.map(item => <div className="evidence" key={item.id}>{item.quote}<span>笔记来源{item.locator?.page ? ` · 第 ${item.locator.page} 页` : ''}</span></div>)}
                  {!inspectorData.evidence.length && <div className="evidence">本地笔记正文<span>原始内容</span></div>}
                </section>
                <section className="inspector-section">
                  <h3>AI 线索</h3>
                  <p className="muted-copy">手动触发分析，结果会保留来源。</p>
                </section>
                <div className="inspector-actions">
                  {saveStatus === 'error' && !editorInvalid && (
                    <>
                      <button type="button" onClick={() => void store.getState().save()}>
                        重试保存
                      </button>
                      <button type="button" onClick={() => void store.getState().saveAsNew()}>
                        另存为新笔记
                      </button>
                    </>
                  )}
                  {active.deletedAt ? (
                    <button type="button" disabled={busy} onClick={() => void store.getState().setDeleted(false)}>
                      <RotateCcw size={16} />
                      恢复笔记
                    </button>
            ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        onDelete({ id: active.id, revision: active.revision, title: displayTitle(draft.title) })
                      }
                    >
                      <Trash2 size={16} />
                      移到回收站
                    </button>
                  )}
                </div>
              </>

  );
}
