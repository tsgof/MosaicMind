import type { ReactNode } from 'react';
import type { DiagramType } from './writingFormats';

// Schematic previews, not renderer output. Shapes distinguish templates even in forced colors.
const sketches: Record<DiagramType, ReactNode> = {
  bar: <><path d="M5 4v18h30"/><path d="M9 21V13h5v8m4 0V6h5v15m4 0V10h5v11"/></>,
  line: <><path d="M5 4v18h30m-25-5 7-5 6 2 9-9"/><circle cx="17" cy="12" r="1"/><circle cx="32" cy="5" r="1"/></>,
  pie: <><path d="M19 3v10l8 6A10 10 0 1 1 19 3Z"/><path d="M23 3v8h8a8 8 0 0 0-8-8Zm1 12h8a10 10 0 0 1-2 5Z"/></>,
  flowchart: <><rect x="14" y="2" width="12" height="5" rx="2"/><path d="M20 7v2m0 0 6 4-6 4-6-4Zm-6 4H8v6m18-6h6v6"/><rect x="3" y="19" width="10" height="5" rx="1"/><rect x="27" y="19" width="10" height="5" rx="1"/></>,
  sequence: <><rect x="4" y="2" width="8" height="4" rx="1"/><rect x="28" y="2" width="8" height="4" rx="1"/><path d="M8 6v18m24-18v18" strokeDasharray="2 2"/><path d="M9 11h21l-3-2m3 2-3 2m4 6H10l3-2m-3 2 3 2"/></>,
  er: <><rect x="2" y="4" width="12" height="16" rx="1"/><rect x="26" y="4" width="12" height="16" rx="1"/><path d="M2 9h12m12 0h12M5 13h6m-6 3h4m20-3h6m-6 3h4m-19-3h12m-4 0 4-3m-4 3 4 3"/></>,
  mindmap: <><rect x="14" y="9" width="12" height="8" rx="3"/><path d="M14 12C9 12 12 5 7 5H3m11 10c-5 0-2 6-7 6H3m23-9c5 0 2-7 7-7h4m-11 10c5 0 2 6 7 6h4"/></>,
  gantt: <><path d="M6 3v19h30M14 3v19m9-19v19m9-19v19" strokeDasharray="2 2"/><path d="M8 6h12v4H8zm7 9h12v4H15zm14-4h7v4h-7z"/></>,
  state: <><circle cx="5" cy="13" r="2" fill="currentColor"/><path d="M7 13h7m-3-2 3 2-3 2m13-2h7m-3-2 3 2-3 2"/><rect x="14" y="9" width="10" height="8" rx="3"/><circle cx="35" cy="13" r="4"/><circle cx="35" cy="13" r="1" fill="currentColor"/></>,
};

export function WritingDiagramPreview({ type }: { type: DiagramType }) {
  return <svg className="writing-diagram-preview" viewBox="0 0 40 26" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {sketches[type]}
  </svg>;
}
