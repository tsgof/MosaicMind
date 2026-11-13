import { VectorCopy } from '../ui/VectorCopy';
import { useEffect, useState } from 'react';
import { renderMermaidDataUrl } from '../services/mermaidRender';

export function MermaidDiagram({ source }: { source: string }) {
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

  if (result?.source === source && result.url)
    return (
      <div className="markdown-mermaid">
        <img src={result.url} alt="Mermaid 图表" />
      </div>
    );
  return (
    <VectorCopy as="div" className="markdown-mermaid">
      {result?.source === source && result.error ? (
        <>
          <pre>
            <code>{source}</code>
          </pre>
          <VectorCopy as="p" role="alert">
            图表渲染失败：{result.error}。源码已保留。
          </VectorCopy>
        </>
      ) : (
        <>
          <pre>
            <code>{source}</code>
          </pre>
          <VectorCopy as="p" role="status">
            正在渲染 Mermaid 图表…
          </VectorCopy>
        </>
      )}
    </VectorCopy>
  );
}
