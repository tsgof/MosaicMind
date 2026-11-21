import { VectorCopy } from '../ui/VectorCopy';
import { useContext, useEffect, useState } from 'react';
import { renderMermaidDataUrl } from '../services/mermaidRender';
import { MermaidViewer } from './MermaidViewer';
import { MermaidSourceNavigation, type LocateMermaidSource } from './mermaidSourceNavigation';
import { MermaidSourceTabs, type MermaidTab } from './MermaidSourceTabs';
import { MermaidSourceCode } from './MermaidSourceCode';
import { VectorButton } from '../ui/VectorButton';

export function MermaidDiagram({ source, position }: {
  source: string; position?: Parameters<LocateMermaidSource>[0] | undefined;
}) {
  const scope = useContext(MermaidSourceNavigation);
  const locate = scope?.locate;
  const [tab, setTab] = useState<MermaidTab>('preview');
  type DiagramResult = { source: string; url?: string; error?: string };
  const [opened, setOpened] = useState<DiagramResult | null>(null);
  const [result, setResult] = useState<DiagramResult | null>(null);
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
    return () => { current = false; };
  }, [source]);

  const current = result?.source === source ? result : null;
  const preview = current?.url ? (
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
  );
  const back = position && locate && <VectorButton type="button" onClick={() => locate(position)}>返回 Mermaid 源码</VectorButton>;
  return (
    <figure className="markdown-mermaid" data-type="mermaid">
      <MermaidSourceTabs value={tab} onChange={setTab} actions={((tab === 'preview' && current?.url) || back) &&
        <div className="preview-mermaid-actions">
          {tab === 'preview' && current?.url && <VectorButton type="button" aria-haspopup="dialog" onClick={() => setOpened(current)}>放大图表</VectorButton>}
          {back}
        </div>} preview={preview} source={<MermaidSourceCode source={source} allowed={scope?.canCopy} />} />
      {current?.url && opened === current && <MermaidViewer url={current.url} close={() => setOpened(null)} />}
    </figure>
  );
}
