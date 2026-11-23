import { useStore } from 'zustand';
import type { RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import type { WorkspaceStore } from '../../state/workspace';
import type { MarkdownParseResult } from '../../services/markdownPipeline';
import { VectorCopy } from '../../ui/VectorCopy';
import { validMapping, type SourceStats } from '../markdownDerived';
import { MarkdownCursorPosition } from './MarkdownCursorPosition';

const counts = (stats: SourceStats) => `${stats.characters} 字符 · 中文 ${stats.han} · 英文 ${stats.english} 词`;

export function MarkdownStatusStatistics({ analysis, selectionStats, source, view, showCursor, store }: {
  analysis: MarkdownParseResult | null;
  selectionStats: SourceStats | null;
  source: RefObject<HTMLElement | null>;
  view: RefObject<EditorView | null>;
  showCursor: boolean;
  store: WorkspaceStore;
}) {
  const noteId = useStore(store, state => state.session?.noteId);
  const version = useStore(store, state => state.session?.localVersion);
  const derived = noteId !== undefined && version !== undefined && validMapping(analysis, noteId, version)
    ? analysis?.analysis.derived : undefined;
  const structure = derived?.structure;
  return <VectorCopy as="div" className="markdown-statistics">
    {showCursor && <MarkdownCursorPosition source={source} view={view} />}
    <VectorCopy as="span">{derived ? `源码 ${counts(derived.stats)}` : '源码统计更新中…'}</VectorCopy>
    {selectionStats && <VectorCopy as="span">选区 {counts(selectionStats)}</VectorCopy>}
    <details key={noteId} className="markdown-statistics-detail">
      <VectorCopy as="summary">统计详情</VectorCopy>
      <div className="markdown-statistics-detail-body">
        <VectorCopy as="p">{structure ? `全文结构：${structure.lines} 行 · ${structure.paragraphs} 段 · ${structure.images} 张图片 · ${structure.codeBlocks} 个代码块` : '全文结构统计更新中…'}</VectorCopy>
        <VectorCopy as="p">行数含空行，不计软换行。段落、Markdown 图片和代码块按语法计数，不随选区或预览开合变化。</VectorCopy>
        <VectorCopy as="p">字数含语法与空白；换行算一个字符。中文计 Han 字符，英文计 A–Z 连续词（可含内部撇号或连字符）。多选区分别统计后相加。</VectorCopy>
      </div>
    </details>
  </VectorCopy>;
}
