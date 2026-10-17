import { describe, expect, it } from 'vitest';
import { decodeNoteContent, encodeNoteContent, markdownContent, richTextContent } from './noteContent';
import { prepareNote } from '../services/prepareNote';
import { legacyBackupDocument } from './backup';
import { damagedContents, legacyRichDocument, markdownSources } from '../test/fixtures/noteFidelity';

describe('versioned authoritative note content', () => {
  it.each(markdownSources)('preserves full source and text format: %j', source => {
    const content = { ...markdownContent(source), textFormat: { ...markdownContent(source).textFormat, bom: true } };
    expect(decodeNoteContent(encodeNoteContent(content))).toEqual(content);
    expect(prepareNote({ title: '重命名不会改写正文', content }).plainText).toBe(source);
    expect(prepareNote({ title: '', content }).draft.content).toEqual(content);
  });
  it('adapts old bare rich text without normalizing any supported nodes or marks', () => {
    const original = JSON.stringify(legacyRichDocument);
    expect(decodeNoteContent(original)).toEqual(richTextContent(legacyRichDocument));
    expect(legacyBackupDocument(decodeNoteContent(original))).toEqual(legacyRichDocument);
    expect(JSON.stringify(legacyRichDocument)).toBe(original);
  });
  it.each(damagedContents)('refuses corrupt/unknown contents rather than supplying an empty draft: %s', json => {
    expect(() => decodeNoteContent(json)).toThrow(/原始记录已保留/);
  });
  it('derives plain text from the same content and ignores a forged caller index', () => {
    const prepared = prepareNote({ title: 'title', content: markdownContent('真正正文  \n'), ...{ plainText: 'forged' } });
    expect(prepared.plainText).toBe('真正正文  \n');
    expect(prepared.draft).not.toHaveProperty('plainText');
    expect(() => legacyBackupDocument(prepared.draft.content)).toThrow(/v1 备份不支持 Markdown/);
  });
});
