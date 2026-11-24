import { useEffect, useRef } from 'react';
import type { TableLayoutPlan } from './markdownTableLayoutPlan';
import { VectorButton } from '../ui/VectorButton';

function rowName(row: number) { return row ? `数据行 ${row}` : '表头'; }

export function TableMergeConfirmation({ hidden, rebind, confirm, cancel }: Pick<TableLayoutPlan, 'hidden' | 'rebind'> & {
  confirm: () => void; cancel: () => void;
}) {
  const review = useRef<HTMLDivElement>(null);
  useEffect(() => { if (rebind) review.current?.focus(); }, [rebind]);
  return <div ref={review} tabIndex={rebind ? -1 : undefined} role="group"
    aria-label={rebind ? '核对旧合并范围' : '确认合并单元格'} className="preview-table-confirm">
    {rebind && <>
      <p>按旧坐标应用到当前表格，不跟踪移动的内容。请核对范围和保留显示的左上格。</p>
      <ul aria-label="旧合并范围">{rebind.map(({ range, anchor }) => <li key={`${range.top}:${range.left}`}>
        {rowName(range.top)}{range.top !== range.bottom && ` 至 ${rowName(range.bottom)}`}，第 {range.left + 1}
        {range.left !== range.right && `–${range.right + 1}`} 列。显示：{anchor || '（空）'}
      </li>)}</ul>
    </>}
    {hidden.length > 0 && <>
      <p>以下 {hidden.length} 格将在合并视图中隐藏，拆分后恢复显示：</p>
      <ul aria-label="将隐藏的非空格">{hidden.map(({ row, column, value }) => <li key={`${row}:${column}`}>
        {rowName(row)}，第 {column + 1} 列：{value}
      </li>)}</ul>
    </>}
    <div className="preview-table-confirm-buttons">
      <VectorButton type="button" onClick={confirm}>{rebind ? '确认重新绑定' : '确认合并'}</VectorButton>
      <VectorButton type="button" onClick={cancel}>{rebind ? '取消重新绑定' : '取消合并'}</VectorButton>
    </div>
  </div>;
}
