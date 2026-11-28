import { describe, expect, it } from 'vitest';
import { createNoteLinkResolver, type NoteLinkCandidate } from '../domain/noteLinkResolution';
import { collectNoteLinkOccurrences, noteLinkSourceLimit } from './noteLinkOccurrences';

describe('note link foundation', () => {
  it('locates each occurrence in the original BOM, CRLF and UTF-16 source', () => {
    const source = '\ufeff# 标题\r\n\r\n😀 [[入口]] 和 **[[ 入口 | 说明 ]]**\r\n\r\n> [[入口]]';
    const expected = [
      { raw: '[[入口]]', from: source.indexOf('[[入口]]'), target: '入口', label: null },
      { raw: '[[ 入口 | 说明 ]]', from: source.indexOf('[[ 入口 | 说明 ]]'), target: '入口', label: '说明' },
      { raw: '[[入口]]', from: source.lastIndexOf('[[入口]]'), target: '入口', label: null },
    ];
    const result = collectNoteLinkOccurrences(source);
    expect(result).toEqual({ kind: 'ok', occurrences: expected.map(({ raw, ...item }) => ({
      ...item, to: item.from + raw.length,
    })) });
    if (result.kind !== 'ok') throw new Error('Expected occurrences');
    expect(result.occurrences.map(({ from, to }) => source.slice(from, to))).toEqual(expected.map(item => item.raw));
  });

  it('does not interpret protected Markdown or the deferred migration syntax', () => {
    const source = [
      '---', 'title: "[[元数据]]"', '---', '',
      '`[[代码]]` 和 $[[数学]]$ 和 \\[[字面]]', '',
      '```md', '[[围栏]]', '```', '',
      '<!-- [[注释]] -->', '',
      '[外链 [[标签]]](https://example.invalid) 和 ![图 [[标签]]](a.png)', '',
      '![[附件]] [[目录/同名]] [[同名#小节]] [[同名#^块]] [[ ]] [[空| ]] [[[括号]]] [[前\u2028后]]', '',
      '[[正常]]',
    ].join('\n');
    const from = source.lastIndexOf('[[正常]]');
    expect(collectNoteLinkOccurrences(source)).toEqual({ kind: 'ok', occurrences: [
      { from, to: source.length, target: '正常', label: null },
    ] });
  });

  it('reports a budget overrun separately from a source without links', () => {
    expect(collectNoteLinkOccurrences('plain')).toEqual({ kind: 'ok', occurrences: [] });
    expect(collectNoteLinkOccurrences(' '.repeat(noteLinkSourceLimit) + '[[note]]')).toEqual({ kind: 'source_limit' });
  });

  const note = (id: string, title: string, rest: Partial<NoteLinkCandidate> = {}): NoteLinkCandidate =>
    ({ id, title, projectId: 'project', deletedAt: null, ...rest });

  it('resolves only active notes in the same project and does not guess on duplicates', () => {
    const resolve = createNoteLinkResolver('project', [
      note('b', '同名'), note('a', '同名'), note('n', 'Café'),
      note('foreign', '同名', { projectId: 'other' }), note('legacy', '旧库', { projectId: null }),
      note('trash', '已删', { deletedAt: '2026-11-27' }),
    ]);
    expect(resolve('同名')).toEqual({ kind: 'ambiguous', noteIds: ['a', 'b'] });
    expect(resolve('Cafe\u0301')).toEqual({ kind: 'resolved', noteId: 'n' });
    expect(resolve('café')).toEqual({ kind: 'missing' });
    expect(resolve('旧库')).toEqual({ kind: 'missing' });
    expect(resolve('已删')).toEqual({ kind: 'missing' });
    expect(resolve('同名', 'foreign')).toEqual({ kind: 'stale_binding' });
  });

  it('keeps an explicit binding after rename and never falls back to a new note using the old title', () => {
    const renamed = note('original', '新标题');
    const replacement = note('replacement', '旧标题');
    expect(createNoteLinkResolver('project', [renamed, replacement])('旧标题', 'original'))
      .toEqual({ kind: 'resolved', noteId: 'original' });
    expect(createNoteLinkResolver('project', [replacement, { ...renamed, deletedAt: '2026-11-27' }])('旧标题', 'original'))
      .toEqual({ kind: 'stale_binding' });
  });
});
