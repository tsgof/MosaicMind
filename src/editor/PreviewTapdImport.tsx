import { useState, type ReactNode } from 'react';
import { VectorButton } from '../ui/VectorButton';
import type { ResolveTableActions } from './PreviewTableActions';
import type { planTapdTableImport } from './markdownTapdImport';

export type TapdImportIntent = Omit<ReturnType<typeof planTapdTableImport>, 'patches'> & { apply(): void };
export function PreviewTapdImport({ offset, resolve, children }: { offset: number; resolve: ResolveTableActions; children: ReactNode }) {
  const [plan, setPlan] = useState<TapdImportIntent | null>(null);
  const [error, setError] = useState('');
  return <div className="preview-tapd-import">
    <p>{children}</p>
    <VectorButton type="button" aria-expanded={!!plan} onClick={() => {
      try { setError(''); setPlan(resolve(offset, false, true).tapd ?? null); }
      catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    }}>导入 TAPD 表格</VectorButton>
    {error && <p role="alert">{error}</p>}
    {plan && <div role="group" aria-label="TAPD 表格转换预览">
      <p>原始 TAPD</p><pre><code>{plan.expected}</code></pre>
      <p>转换后的 GFM 网格 · {plan.ranges.length} 个合并范围</p><pre><code>{plan.grid}</code></pre>
      {plan.ranges.length > 0 && <ul>{plan.ranges.map(range => <li key={`${range.top}:${range.left}`}>
        数据行 {range.top}–{range.bottom}，第 {range.left + 1}–{range.right + 1} 列
      </li>)}</ul>}
      <VectorButton type="button" onClick={() => {
        try { plan.apply(); setPlan(null); }
        catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
      }}>确认导入 TAPD</VectorButton>
      <VectorButton type="button" onClick={() => { setPlan(null); setError(''); }}>取消导入 TAPD</VectorButton>
    </div>}
  </div>;
}
