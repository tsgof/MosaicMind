import type { Root } from 'hast';
import { externalVideoLine } from '../domain/markdownExternalVideo';

// Recognize only standalone paragraph syntax reported by the parser. Text in fences,
// inline code, raw HTML, multiline paragraphs and nested contexts is not a player.
export function markExternalVideoParagraphs(tree: Root, source: string): void {
  if (!source.includes('!video[')) return;
  for (const node of tree.children) {
    if (node.type !== 'element' || node.tagName !== 'p') continue;
    const { start, end } = node.position ?? {};
    if (start?.offset === undefined || end?.offset === undefined || end.offset - start.offset > 4352) continue;
    const video = externalVideoLine(source.slice(start.offset, end.offset));
    if (!video) continue;
    node.properties.dataExternalVideo = video.url;
    node.properties.dataExternalVideoLabel = video.label;
    node.children = [{ type: 'element', tagName: 'a', properties: { href: video.url }, children: [{ type: 'text', value: video.label }] }];
  }
}
