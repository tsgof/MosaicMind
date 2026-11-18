import { VectorButton } from '../../ui/VectorButton';
import { VectorSelect } from '../../ui/VectorSelect';
import { useState } from 'react';
import type { TableSortAction } from '../markdownTableSort';

export function MarkdownTableSort({ column, disabled, sort }: { column: number; disabled: boolean; sort(action: TableSortAction): void }) {
  const [by, setBy] = useState<TableSortAction['by']>('text');
  return <div className="table-editor-actions table-editor-sort" role="group" aria-label="当前列排序">
    <label>排序方式 <VectorSelect aria-label="表格排序方式" value={by} disabled={disabled} onChange={event => setBy(event.target.value === 'number' ? 'number' : 'text')}>
      <option value="text">自然文本</option>
      <option value="number">十进制数字</option>
    </VectorSelect></label>
    <VectorButton type="button" disabled={disabled} onClick={() => sort({ kind: 'sort_rows', column, by, direction: 'asc' })}>当前列升序</VectorButton>
    <VectorButton type="button" disabled={disabled} onClick={() => sort({ kind: 'sort_rows', column, by, direction: 'desc' })}>当前列降序</VectorButton>
  </div>;
}
