// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { MarkdownPreviewContent } from './MarkdownPreviewContent';
import { footnoteDefinition } from './previewFootnotes';
import { analyzeMarkdown } from '../services/markdownPipeline';

it.each(['中文', 'MiXeD', 'A&B'])('binds only real references to the sanitized definition of %j', label => {
  const source = `正文[^${label}]，再引用[^${label}]，未定义[^缺失]。\n\n[^${label}]: **内容** 与 [危险](javascript:evil)。\n`;
  const analysis = analyzeMarkdown(source);
  const view = render(<MarkdownPreviewContent analysis={analysis} previewFootnotes />);
  const anchors = [...view.container.querySelectorAll<HTMLAnchorElement>('a[data-preview-footnote-label]')];
  expect(anchors).toHaveLength(2);
  const [first, second] = anchors as [HTMLAnchorElement, HTMLAnchorElement];
  expect(first).toHaveAttribute('data-preview-footnote-label', label);
  expect(second.id).not.toBe(first.id);
  expect(first.hash).toBe(second.hash);
  expect(view.container.querySelector('section.footnotes li')?.id).toBe(first.hash.slice(1));
  const target = footnoteDefinition(analysis.tree, first.hash);
  expect(target?.properties.id).toBe(first.hash.slice(1));
  expect(view.container.querySelector('section.footnotes strong')).toHaveTextContent('内容');
  expect(view.container.querySelector('a[href^="javascript:"]')).not.toBeInTheDocument();
  expect(view.container.querySelector('.markdown-preview-body')?.textContent).toContain('[^缺失]');
  expect(footnoteDefinition(analysis.tree, '#markdown-preview-fn-missing')).toBeUndefined();
  view.rerender(<MarkdownPreviewContent analysis={analysis} />);
  expect(view.container.querySelector('[data-preview-footnote-label]')).not.toBeInTheDocument();
  expect(view.container.querySelector('a[href^="#markdown-preview-fn-"]')).toBeInTheDocument();
  view.unmount();
});
