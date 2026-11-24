import { useId, type FocusEvent, type ReactNode } from 'react';
import type { RootContent } from 'hast';
import { cherryTabClasses } from '../services/cherryPanels';
import './markdownTabs.css';

const hasClass = (node: RootContent, name: string) =>
  node.type === 'element' && Array.isArray(node.properties.className) && node.properties.className.includes(name);

function labelContent(node: RootContent, key: number): ReactNode {
  if (node.type === 'text') return node.value;
  if (node.type !== 'element') return null;
  const children = node.children.map(labelContent);
  if (node.tagName === 'strong') return <strong key={key}>{children}</strong>;
  if (node.tagName === 'em') return <em key={key}>{children}</em>;
  if (node.tagName === 'code') return <code key={key}>{children}</code>;
  // Labels must not contain links or other interactive preview objects.
  if (typeof node.properties.ariaLabel === 'string' && !children.length) return node.properties.ariaLabel;
  return <span key={key}>{children}</span>;
}

function revealFocusedLabel(event: FocusEvent<HTMLInputElement>) {
  // The native radio is 1px tall. Its own focus scroll can leave the
  // visible label and focus ring under the bottom of a short preview pane.
  if (event.currentTarget.matches(':focus-visible'))
    event.currentTarget.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function MarkdownPreviewTabs({ nodes, render }: { nodes: RootContent[]; render(node: RootContent, index: number): ReactNode }) {
  const group = useId();
  const panels = nodes.flatMap(node => {
    if (node.type !== 'element' || !hasClass(node, cherryTabClasses.item)) return [];
    const [title, ...body] = node.children;
    return [{ title: title?.type === 'element' && hasClass(title, cherryTabClasses.title) ? title.children : [], body, start: node.position?.start.offset }];
  });
  return <div className={cherryTabClasses.group}>
    <div className="cherry-tabs--labels" role="radiogroup" aria-label="正文选项卡">
      {panels.map(({ title, start }, i) => <label key={i} className="cherry-tabs--label" id={`${group}-label-${i}`} data-source-start={start}>
        <input className="cherry-tabs--radio" type="radio" name={group} defaultChecked={i === 0} onFocus={revealFocusedLabel} aria-controls={`${group}-panel-${i}`} />
        <span>{title.map(labelContent)}</span>
      </label>)}
    </div>
    <div className="cherry-tabs--panels">
      {panels.map(({ body }, i) => <div key={i} className="cherry-tabs--panel" id={`${group}-panel-${i}`} role="region" aria-labelledby={`${group}-label-${i}`}>
        {body.map(render)}
      </div>)}
    </div>
  </div>;
}
