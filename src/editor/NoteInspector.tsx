import { VectorBox } from '../ui/VectorBox';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { FilePlus2, RotateCcw, Trash2 } from 'lucide-react';
import { displayTitle } from '../domain/notes';
import { contentPlainText } from '../services/prepareNote';
import type { WorkspaceStore } from '../state/workspace';
import type { ExplorerEntity, ExplorerRelation, ExplorerEvidence } from '../domain/explorer';

export function NoteInspector({
  store,
  busy,
  inspectorData,
  selectEntity,
  selectRelation,
  onDelete,
  onCopy,
}: {
  store: WorkspaceStore;
  busy: boolean;
  inspectorData: { entities: ExplorerEntity[]; relations: ExplorerRelation[]; evidence: ExplorerEvidence[] };
  selectEntity(entity: ExplorerEntity): void;
  selectRelation(relation: ExplorerRelation): void;
  onDelete(target: { id: string; revision: number; title: string }): void;
  onCopy(): void;
}) {
  const active = useStore(store, (state) => state.active);
  const title = useStore(store, (state) => state.draft?.title);
  const saveStatus = useStore(store, (state) => state.saveStatus);
  const recoveryHold = useStore(store, (state) => state.recoveryHold);
  const editorInvalid = useStore(store, (state) => state.editorInvalid);
  if (!active || title === undefined) return null;
  const statusText = recoveryHold
    ? '恢复草稿尚未保存'
    : { saved: '已保存在本机', dirty: '等待自动保存', saving: '正在保存', error: '保存失败' }[saveStatus];
  const formatDate = (date: string) =>
    new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
  return (
    <>
      <VectorBox className="inspector-entity">
        <VectorBox className="entity-icon">
          <FilePlus2 size={16} />
        </VectorBox>
        <div>
          <VectorCopy as="strong">{displayTitle(title)}</VectorCopy>
          <VectorCopy as="span">笔记 · 本地内容</VectorCopy>
        </div>
      </VectorBox>
      <VectorBox as="section" className="inspector-section">
        <VectorCopy as="h3">属性</VectorCopy>
        <dl className="metadata">
          <div>
            <VectorCopy as="dt">状态</VectorCopy>
            <VectorCopy as="dd" aria-live="polite">
              {active.deletedAt ? '在回收站' : statusText}
            </VectorCopy>
          </div>
          <div>
            <VectorCopy as="dt">字符数</VectorCopy>
            <VectorCopy as="dd">
              <DraftCharacterCount store={store} />
            </VectorCopy>
          </div>
          <div>
            <VectorCopy as="dt">格式</VectorCopy>
            <VectorCopy as="dd">{active.content.format === 'markdown' ? 'Markdown' : '旧富文本'}</VectorCopy>
          </div>
          <div>
            <VectorCopy as="dt">创建于</VectorCopy>
            <VectorCopy as="dd">{formatDate(active.createdAt)}</VectorCopy>
          </div>
          <div>
            <VectorCopy as="dt">更新于</VectorCopy>
            <VectorCopy as="dd">{formatDate(active.updatedAt)}</VectorCopy>
          </div>
          <div>
            <VectorCopy as="dt">版本</VectorCopy>
            <VectorCopy as="dd">{active.revision}</VectorCopy>
          </div>
        </dl>
      </VectorBox>
      <VectorBox as="section" className="inspector-section">
        <VectorCopy as="h3">
          关联知识 <small>{inspectorData.entities.length + inspectorData.relations.length}</small>
        </VectorCopy>
        {inspectorData.entities.map((entity) => (
          <VectorButton key={entity.id} type="button" className="inspector-link" onClick={() => selectEntity(entity)}>
            {entity.kind} · {entity.name}
          </VectorButton>
        ))}
        {inspectorData.relations.map((relation) => (
          <VectorButton
            key={relation.id}
            type="button"
            className="inspector-link"
            onClick={() => selectRelation(relation)}
          >
            {relation.kind} · {relation.confirmation} ·{' '}
            {relation.confidence === null ? '置信度未知' : `${Math.round(relation.confidence * 100)}%`}
          </VectorButton>
        ))}
        {!inspectorData.entities.length && !inspectorData.relations.length && (
          <VectorCopy as="p" className="muted-copy">
            此笔记暂未关联已确认的实体、关系或证据。
          </VectorCopy>
        )}
      </VectorBox>
      <VectorBox as="section" className="inspector-section">
        <VectorCopy as="h3">来源证据</VectorCopy>
        {inspectorData.evidence.map((item) => (
          <VectorBox copy as="div" className="evidence" key={item.id}>
            {item.quote}
            <VectorCopy as="span">笔记来源{item.locator?.page ? ` · 第 ${item.locator.page} 页` : ''}</VectorCopy>
          </VectorBox>
        ))}
        {!inspectorData.evidence.length && (
          <VectorBox copy as="div" className="evidence">
            本地笔记正文<VectorCopy as="span">原始内容</VectorCopy>
          </VectorBox>
        )}
      </VectorBox>
      <VectorBox as="section" className="inspector-section">
        <VectorCopy as="h3">AI 线索</VectorCopy>
        <VectorCopy as="p" className="muted-copy">
          手动触发分析，结果会保留来源。
        </VectorCopy>
      </VectorBox>
      <VectorCopy as="div" className="inspector-actions">
        {saveStatus === 'error' && !editorInvalid && (
          <>
            <VectorButton type="button" onClick={() => void store.getState().save()}>
              重试保存
            </VectorButton>
            <VectorButton type="button" onClick={onCopy}>
              创建工作区副本
            </VectorButton>
          </>
        )}
        {active.deletedAt ? (
          <VectorButton type="button" disabled={busy} onClick={() => void store.getState().setDeleted(false)}>
            <RotateCcw size={16} />
            恢复笔记
          </VectorButton>
        ) : (
          <VectorButton
            type="button"
            disabled={busy}
            onClick={() => onDelete({ id: active.id, revision: active.revision, title: displayTitle(title) })}
          >
            <Trash2 size={16} />
            移到回收站
          </VectorButton>
        )}
      </VectorCopy>
    </>
  );
}

// Isolate the derived count from the inspector tree. Do not allocate a full
// Unicode array on every key; count after the existing preview debounce window.
function DraftCharacterCount({ store }: { store: WorkspaceStore }) {
  const content = useStore(store, (state) => state.draft?.content);
  const [count, setCount] = useState<{ content: typeof content; value: number } | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      let value = 0;
      if (content)
        for (const _character of contentPlainText(content)) {
          void _character;
          value++;
        }
      setCount({ content, value });
    }, 150);
    return () => clearTimeout(timer);
  }, [content]);
  return count?.content === content ? count?.value.toLocaleString('zh-CN') : '更新中…';
}
