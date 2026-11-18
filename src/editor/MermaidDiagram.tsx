import { VectorCopy } from '../ui/VectorCopy';
import { useContext, useEffect, useState } from 'react';
import { renderMermaidDataUrl } from '../services/mermaidRender';

import { MermaidViewer } from './MermaidViewer';
import { MermaidSourceNavigation, type LocateMermaidSource } from './mermaidSourceNavigation';
import { VectorButton } from '../ui/VectorButton';

export function MermaidDiagram({ source, position }: { source: string; position?: Parameters<LocateMermaidSource>[0] | undefined }) {
  const locate = useContext(MermaidSourceNavigation);
  const [openUrl, setOpenUrl] = useState<string | null>(null);
  const [result, setResult] = useState<{ source: string; url?: string; error?: string } | null>(null);
  useEffect(() => {
    let current = true;
    void renderMermaidDataUrl(source).then(
      (url) => {
        if (current) setResult({ source, url });
      },
      (error) => {
        if (current) setResult({ source, error: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [source]);

  const current = result?.source === source ? result : null;
  return (
    <VectorCopy as="div" className="markdown-mermaid">
      {(current?.url || (position && locate)) && (
        <div className="preview-mermaid-actions">
          {current?.url && <VectorButton type="button" aria-haspopup="dialog" onClick={() => setOpenUrl(current.url ?? null)}>放大图表</VectorButton>}
          {position && locate && <VectorButton type="button" onClick={() => locate(position)}>返回 Mermaid 源码</VectorButton>}
        </div>
      )}
      {current?.url ? (
        <img src={current.url} alt="Mermaid 图表" />
      ) : (
        <>
          <pre><code>{source}</code></pre>
          {current?.error ? (
            <VectorCopy as="p" role="alert">图表渲染失败：{current.error}。源码已保留。</VectorCopy>
          ) : (
            <VectorCopy as="p" role="status">正在渲染 Mermaid 图表…</VectorCopy>
          )}
        </>
      )}
      {openUrl && openUrl === current?.url && <MermaidViewer url={openUrl} close={() => setOpenUrl(null)} />}
    </VectorCopy>
  );
}
