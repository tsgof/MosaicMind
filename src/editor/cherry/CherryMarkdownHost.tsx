import { type ReactNode } from 'react';

import type { WorkspaceStore } from '../../state/workspace';

import { markdownSettings } from '../markdownSettings';

import './markdownToc.css';

import { CherryEditorPanel } from './CherryEditorPanel';
import { useCherryController } from './useCherryController';
export function CherryMarkdownHost({ store, disabled, settings = markdownSettings, context }: { store: WorkspaceStore; disabled: boolean; settings?: typeof markdownSettings; context?: ReactNode }) {
const model=useCherryController({store, disabled, settings, context});
return <CherryEditorPanel {...model}/>;
}
