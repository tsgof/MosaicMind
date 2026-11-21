// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { MarkdownPreviewContent } from './MarkdownPreviewContent';

afterEach(cleanup);

it.each(['\n', '\r\n'])('folds only long fenced code, preserving the original code and block identity (%j)', eol => {
  const lines = Array.from({ length: 11 }, (_, index) => `item ${index + 1}`);
  // An empty eleventh source line counts, even though the preview body ends in LF.
  lines[10] = '';
  const source = [
    ['```', ...lines.slice(0, 10), '```'],
    ['```', ...lines, '```'],
    ['> ~~~', ...lines.map(line => `> ${line}`), '> ~~~'],
    [...lines.map(line => `    ${line || 'last'}`)],
  ].map(block => block.join(eol)).join(eol + eol);
  const analysis = analyzeMarkdown(source);
  const view = render(<MarkdownPreviewContent analysis={analysis} noteId="first" />);
  expect(screen.queryByRole('button', { name: '展开代码块' })).not.toBeInTheDocument();
  const code = () => Array.from(view.container.querySelectorAll('pre code'), node => node.textContent);
  const full = code();
  view.rerender(<MarkdownPreviewContent analysis={analysis} noteId="first" foldLongCode />);
  const expands = screen.getAllByRole('button', { name: '展开代码块' });
  expect(expands).toHaveLength(2);
  const block = expands[0]!.closest<HTMLElement>('.preview-code')!;
  fireEvent.click(expands[0]!);
  expect(within(block).getByRole('button', { name: '收起代码块' })).toHaveFocus();
  expect(screen.getAllByRole('button', { name: '展开代码块' })).toEqual([expands[1]]);
  expect(code()).toEqual(full);
  view.rerender(<MarkdownPreviewContent analysis={analysis} noteId="second" foldLongCode />);
  expect(screen.getAllByRole('button', { name: '展开代码块' })).toHaveLength(2);
});
