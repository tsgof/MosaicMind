import type { TextDirective } from 'mdast-util-directive';

const basePattern = /^\p{Script=Han}+(?: \p{Script=Han}+)*$/u;
const readingPattern = /^[a-züêāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹḿ]+(?:[ '’-][a-züêāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹḿ]+)*$/iu;
export const pinyinLimits = { base: 64, reading: 256 } as const;

export function validPinyin(base: string, reading: string) {
  return base.length <= pinyinLimits.base && reading.length <= pinyinLimits.reading &&
    basePattern.test(base) && readingPattern.test(reading.normalize('NFC'));
}

export function pinyinDirective(node: TextDirective) {
  const attributes = node.attributes, text = node.children[0];
  if (node.name !== 'pinyin' || !attributes || Object.keys(attributes).length !== 1 ||
      node.children.length !== 1 || text?.type !== 'text') return;
  const { reading } = attributes;
  if (typeof reading === 'string' && validPinyin(text.value, reading)) return { base: text.value, reading };
}
