import { useMemo, type ReactNode } from 'react';
import type { RootContent } from 'hast';
import { highlightMermaidSource } from '../services/markdownPipeline';
import { PreviewCopyAction } from './PreviewCopyAction';

function sourceSpan(node: RootContent, index: number): ReactNode {
  if (node.type === 'text') return node.value;
  if (node.type !== 'element') return null;
  return <span key={index} className={Array.isArray(node.properties.className) ? node.properties.className.join(' ') : undefined}>
    {node.children.map(sourceSpan)}
  </span>;
}

export function MermaidSourceCode({ source, allowed }: { source: string; allowed?: (() => boolean) | undefined }) {
  const code = useMemo(() => highlightMermaidSource(source).map(sourceSpan), [source]);
  const gutter = useMemo(() => {
    const lines = source.split('\n').length;
    return lines <= 4096 ? Array.from({ length: lines }, (_, i) => i + 1).join('\n') : undefined;
  }, [source]);
  return <div className="mermaid-source-code">
    <pre>
      {gutter && <span className="preview-line-numbers" aria-hidden="true">{gutter}</span>}
      <code>{code}</code>
    </pre>
    <PreviewCopyAction key={source} value={source} label="复制 Mermaid 源码" allowed={allowed} useCherryIcon />
  </div>;
}
