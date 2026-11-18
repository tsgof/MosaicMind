import { useContext } from 'react';
import { PreviewTaskEditing } from './previewTaskEditing';
import { VectorToggle } from '../ui/VectorToggle';

export function PreviewTaskCheckbox({ itemFrom, checked, label }: { itemFrom: number | undefined; checked: boolean; label: string | undefined }) {
  const setTask = useContext(PreviewTaskEditing);
  const editable = setTask !== null && itemFrom !== undefined;
  const name = editable ? '切换任务状态' : '只读任务状态';
  return <VectorToggle className="preview-task-checkbox" type="checkbox" checked={checked} disabled={!editable} aria-label={label ? `${name}：${label}` : name}
    onChange={editable ? event => setTask({ itemFrom, checked: event.currentTarget.checked }) : undefined} />;
}
