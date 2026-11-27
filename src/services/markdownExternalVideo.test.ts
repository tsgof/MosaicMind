import { describe, expect, it } from 'vitest';
import { externalMp4Url, externalVideoLine } from '../domain/markdownExternalVideo';
import { analyzeMarkdown } from './markdownPipeline';

const remote = 'https://video.example.test/clip.MP4?confirm=synthetic';
const spelling = `!video[片段](${remote}){poster=https://cover.example.test/cover.png}`;

describe('external MP4 preview metadata', () => {
  it('recognizes only a standalone source paragraph, with inert poster and unmodified AST position', () => {
    const source = [spelling, `说明 ${spelling}`, `> ${spelling}`, `\`${spelling}\``, `~~~md\n${spelling}\n~~~`,
      `<video src="${remote}"></video>`, '[普通链接](' + remote + ')'].join('\n\n');
    const analysis = analyzeMarkdown(source);
    const videos = analysis.tree.children.filter(node => node.type === 'element' && node.properties.dataExternalVideo);
    expect(videos).toMatchObject([{ tagName: 'p', properties: { dataExternalVideo: remote, dataExternalVideoLabel: '片段' },
      children: [{ tagName: 'a', properties: { href: remote } }] }]);
    expect(videos[0]?.position?.end.offset).toBe(spelling.length);
    expect(analysis.ast.children[0]?.type).toBe('paragraph');
    expect(JSON.stringify(analysis.tree).match(/dataExternalVideo"/gu)).toHaveLength(1);
  });
  it.each(['http://video.example.test/a.mp4', 'https://127.0.0.1/a.mp4', 'https://[::1]/a.mp4', 'https://server.local/a.mp4',
    'https://name:pw@video.example.test/a.mp4', 'https://video.example.test:444/a.mp4', 'https://video.example.test/a.m3u8'])('rejects %s', address => {
    expect(externalMp4Url(address)).toBeNull();
    expect(externalVideoLine(`!video[片段](${address})`)).toBeNull();
  });
});
