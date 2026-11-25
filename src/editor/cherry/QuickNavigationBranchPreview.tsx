import { Bookmark, Pencil } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ancestorTitles, type Branch } from './quickNavigationBranches';

export function QuickNavigationBranchPreview({ branch, jump, saved, disabled, toggleBookmark, nameEditor }: {
  branch: Branch; jump(id: string): void; saved: boolean; disabled: boolean;
  toggleBookmark(): void; nameEditor: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  return <>
    {branch.parent && <small className="quick-navigation-section">{ancestorTitles(branch)}</small>}
    <header className="quick-branch-header">
      <button type="button" className="quick-branch-title" onMouseDown={event => event.preventDefault()} onClick={() => jump(branch.entry.id)}>{branch.entry.text}</button>
      <button type="button" className="quick-branch-icon" aria-label="书签" aria-pressed={saved} title={saved ? '取消书签' : '添加书签'} disabled={disabled}
        onMouseDown={event => event.preventDefault()} onClick={() => { setEditing(false); toggleBookmark(); }}><Bookmark size={15} aria-hidden="true" /></button>
      {saved && <button type="button" className="quick-branch-icon" aria-label="编辑书签名称" title="编辑书签名称" aria-expanded={editing}
        disabled={disabled} onClick={() => setEditing(value => !value)}><Pencil size={14} aria-hidden="true" /></button>}
    </header>
    {!!branch.children.length && <ul aria-label="下一级标题">{branch.children.map(({ entry }) => <li key={entry.id}>
      <button type="button" data-branch-child onMouseDown={event => event.preventDefault()} onClick={() => jump(entry.id)}>{entry.text}</button>
    </li>)}</ul>}
    {saved && editing && nameEditor}
  </>;
}
