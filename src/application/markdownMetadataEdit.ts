import { isMap, isScalar, parseDocument } from 'yaml';
import { findMarkdownFrontMatter } from '../domain/markdownFrontMatter';
import { validateSourcePatches, type SourcePatch } from './markdownPatch';

const maxMetadataSize = 16_384;
export const maxMetadataValue = 512;
interface MetadataField { key: string; kind: 'text' | 'number' | 'boolean'; value: string }
interface Field extends MetadataField {
  from: number; to: number; style: 'PLAIN' | 'QUOTE_SINGLE' | 'QUOTE_DOUBLE';
}

function metadataFields(source: string) {
  const range = findMarkdownFrontMatter(source);
  if (!range || range.format !== 'yaml') throw new Error('只支持已闭合的文首 YAML 元数据。');
  if (range.bodyTo - range.bodyFrom > maxMetadataSize) throw new Error('YAML 元数据超过 16,384 个 UTF-16 单元，请在源码中修改。');
  const body = source.slice(range.bodyFrom, range.bodyTo);
  const doc = parseDocument(body, { uniqueKeys: true, version: '1.2', schema: 'core' });
  const map = doc.contents;
  if (doc.errors.length || doc.warnings.length || doc.directives.yaml.version !== '1.2' || !isMap(map) || map.flow || map.anchor || map.tag)
    throw new Error('无法安全识别 YAML 字段。请检查语法、重复键或特殊结构，并在源码中修改。');
  const fields: Field[] = [];
  for (const { key, value } of map.items) {
    // String keys only, no YAML merge semantics or duplicate/ambiguous aliases.
    if (!isScalar(key) || typeof key.value !== 'string' || key.value === '<<' || key.anchor || key.tag || !key.range)
      throw new Error('存在非字符串键、合并键或带标记的键，请在源码中修改。');
    if (!isScalar(value) || !value.range || value.anchor || value.tag) continue;
    const style = value.type;
    if (style !== 'PLAIN' && style !== 'QUOTE_SINGLE' && style !== 'QUOTE_DOUBLE') continue;
    const [start, finish] = value.range;
    const raw = body.slice(start, finish);
    if (!raw || /[\r\n]/u.test(body.slice(key.range[0], finish))) continue;
    const typedValue: unknown = value.value;
    let kind: Field['kind'];
    if (typeof typedValue === 'string') kind = 'text';
    else if (typeof typedValue === 'boolean') kind = 'boolean';
    else if (typeof typedValue === 'number' && Number.isFinite(typedValue) && (!Number.isInteger(typedValue) || Number.isSafeInteger(typedValue))) kind = 'number';
    else continue;
    if (kind !== 'text' && style !== 'PLAIN') continue;
    const display = kind === 'number' ? raw : String(typedValue);
    if (!key.value || key.value.length > 128 || /[\p{Cc}\p{Cf}]/u.test(key.value) || display.length > maxMetadataValue || /[\p{Cc}\u2028\u2029]/u.test(display)) continue;
    fields.push({ key: key.value, kind, value: display, from: range.bodyFrom + start, to: range.bodyFrom + finish, style });
  }
  return fields;
}

export function queryMarkdownMetadata(source: string): MetadataField[] {
  return metadataFields(source).map(({ key, kind, value }) => ({ key, kind, value }));
}

export function planMarkdownMetadataEdit(source: string, key: string, next: string): SourcePatch | null {
  const field = metadataFields(source).find(item => item.key === key);
  if (!field) throw new Error('该字段不能从面板修改，请回源码编辑。');
  if (next.length > maxMetadataValue || /[\p{Cc}\u2028\u2029]/u.test(next)) throw new Error('请输入不超过 512 个字符的单行内容。');
  if (field.value === next) return null;
  if (field.kind === 'boolean' && next !== 'true' && next !== 'false') throw new Error('请选择 true 或 false。');
  if (field.kind === 'number' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(next)) throw new Error('请输入有限的十进制数字。');
  const quoted = JSON.stringify(next);
  const options = field.kind !== 'text' ? [next] : field.style === 'QUOTE_SINGLE' ? [`'${next.replaceAll("'", "''")}'`]
    : field.style === 'QUOTE_DOUBLE' ? [quoted] : [next, quoted];
  for (const insert of options) {
    const { from, to } = field;
    const patch = { from, to, expected: source.slice(from, to), insert };
    validateSourcePatches(source, [patch]);
    // Reparse the proposed exact bytes. A plain string like "false", "[]" or
    // "x # y" must not change type, consume the comment or create a new node.
    try {
      const revised = metadataFields(source.slice(0, from) + insert + source.slice(to)).find(item => item.key === key);
      if (revised?.from === from && revised.to === from + insert.length && revised.kind === field.kind && revised.value === next) return patch;
    } catch { /* Fall back only to the quoted spelling, never to a wider rewrite. */ }
  }
  throw new Error('该值无法安全写入此字段，请检查类型与格式。');
}
