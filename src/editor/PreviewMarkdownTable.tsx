import type { Element } from 'hast';
import type { ReactNode } from 'react';
import { PreviewTableActions, type ResolveTableActions } from './PreviewTableActions';

export function PreviewMarkdownTable({ node, kind, location, resolve, edit, children }: {
  node: Element; kind: 'top' | 'nested' | undefined; location: { 'data-source-start': number | undefined; 'data-source-end': number | undefined };
  resolve: ResolveTableActions | undefined; edit: ((offset: number) => void) | undefined; children: ReactNode;
}) {
  const offset = node.position?.start.offset;
  const top = kind === 'top';
  const merged = node.properties.dataMergedTable === true;
  return <div {...location} className="preview-table">
    {node.properties.dataInvalidTableLayout && <p role="status">合并布局未应用；请检查源码中的表格布局标记。</p>}
    {offset !== undefined && (top ? edit || resolve : resolve && kind === 'nested')
      ? <PreviewTableActions offset={offset} nested={!top} merged={merged} invalidLayout={node.properties.dataInvalidTableLayout === true} onEditTable={top ? edit : undefined} resolve={resolve}>{children}</PreviewTableActions>
      : <table>{children}</table>}
  </div>;
}
