import { type ReactNode } from 'react';

import type { WorkspaceStore } from '../../state/workspace';

import { markdownSettings } from '../markdownSettings';

import './markdownToc.css';

import { CherryEditorPanel } from './CherryEditorPanel';
import { useCherryController } from './useCherryController';
export function CherryMarkdownHost({ store, disabled, settings = markdownSettings, context, writingPrototype = false }: { store: WorkspaceStore; disabled: boolean; settings?: typeof markdownSettings; context?: ReactNode; writingPrototype?: boolean }) {
const model=useCherryController({store, disabled, settings, context, writingPrototype});
return <CherryEditorPanel {...model}/>;
}
