import { markdownMediaTitle } from './markdownMedia';
import type { ResourceReceipt } from './documentResources';

// Exact grammar, no URL normalization, path resolving or regex replacement of Markdown source.
export function resourceId(value: string): string | null {
  return /^mosaicmind-resource:([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.exec(value)?.[1] ?? null;
}
export function resourceReference(resource: ResourceReceipt): string {
  if (!resourceId(`mosaicmind-resource:${resource.id}`)) throw new Error('资源逻辑身份无效。');
  const label = resource.name.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/[\\`*_[\]<>!&]/g, character => `\\${character}`);
  const title = resource.mediaMime ? ` "${markdownMediaTitle(resource.mediaMime)}"` : '';
  return `${resource.image ? '!' : ''}[${label}](mosaicmind-resource:${resource.id}${title})`;
}
