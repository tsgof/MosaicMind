import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { VectorBox } from '../ui/VectorBox';
import { VectorButton } from '../ui/VectorButton';
import { VectorCopy } from '../ui/VectorCopy';
import { contentPlainText } from '../services/prepareNote';
import type { WorkspaceStore } from '../state/workspace';
import type { ExplorerEntity, ExplorerRelation } from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';

type Knowledge = Awaited<ReturnType<ExplorerRepository['listKnowledgeForSource']>>;
const empty: Knowledge = { entities: [], relations: [], evidence: [] };

/** Read only while the details dialog is open, scoped to the displayed note. */
export function NoteKnowledgeDetails({ explorer, noteId, projectId, selectEntity, selectRelation }: {
  explorer: ExplorerRepository | undefined; noteId: string; projectId: string | null;
  selectEntity(entity: ExplorerEntity): void; selectRelation(relation: ExplorerRelation): void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Knowledge | 'error' | null>(null);
  useEffect(() => {
    if (!explorer) return;
    let active = true;
    setResult(null);
    void explorer.listKnowledgeForSource(projectId, 'note', noteId).then(
      data => { if (active) setResult(data); },
      () => { if (active) setResult('error'); },
    );
    return () => { active = false; };
  }, [explorer, noteId, projectId, attempt]);
  if (explorer && result === null) return <VectorCopy as="p" role="status">正在读取关联知识与来源证据…</VectorCopy>;
  if (result === 'error') return <section aria-label="关联知识与来源证据">
    <VectorCopy as="p" role="alert">关联知识与来源证据读取失败。</VectorCopy>
    <VectorButton type="button" onClick={() => { setResult(null); setAttempt(value => value + 1); }}>重试读取</VectorButton>
  </section>;
  const inspectorData = result ?? empty;
  return (
    <>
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
    </>
  );
}

// Isolate the derived count from the inspector tree. Do not allocate a full
// Unicode array on every key; count after the existing preview debounce window.
export function DraftCharacterCount({ store }: { store: WorkspaceStore }) {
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
