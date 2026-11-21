import { BookOpen, CircleAlert, CodeXml, FilePenLine, FileSearch, FileText, LoaderCircle, Lock, PanelsLeftRight, PenLine, TriangleAlert } from 'lucide-react';
import type { WorkspaceState } from '../state/workspaceTypes';
import type { OpenDocumentTab } from '../state/workspaceDocumentTabs';

const modes = {
  source: ['源码', CodeXml], split: ['分栏', PanelsLeftRight], live: ['即时编辑', FilePenLine], preview: ['阅读预览', BookOpen],
} as const;
export function documentTabState(tab: OpenDocumentTab, active?: Pick<WorkspaceState, 'saveStatus' | 'saveProblem' | 'recoveryHold' | 'editorInvalid'>) {
  const mode = tab.session.draft.content.format === 'markdown' ? modes[tab.mode] : ['富文本', FileText] as const;
  const status = active?.editorInvalid ? ['检查正文', CircleAlert, 'attention'] as const
    : active?.recoveryHold ? ['恢复草稿待确认', CircleAlert, 'attention'] as const
    : active?.saveStatus === 'error' ? active.saveProblem === 'conflict' ? ['版本冲突', TriangleAlert, 'attention'] as const : ['保存待核实', FileSearch, 'attention'] as const
    : active?.saveStatus === 'saving' ? ['保存中', LoaderCircle, 'saving'] as const
    : active?.saveStatus === 'dirty' ? ['未保存', PenLine, 'draft'] as const
    : tab.note.deletedAt ? ['只读', Lock, 'neutral'] as const
    : [...mode, 'neutral'] as const;
  return { label: status[0], Icon: status[1], tone: status[2], detail: status[0] === mode[0] ? status[0] : `${status[0]} · ${mode[0]}` };
}
