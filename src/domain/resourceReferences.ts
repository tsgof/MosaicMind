import { markdownMediaTitle } from './markdownMedia';
import type { ResourceReceipt } from './documentResources';

import { resourceId } from './resourceIdentity';
export { resourceId } from './resourceIdentity';

export function resourceReference(resource: ResourceReceipt): string {
  if (!resourceId(`mosaicmind-resource:${resource.id}`)) throw new Error('资源逻辑身份无效。');
  const label = resource.name.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/[\\`*_[\]<>!&]/g, character => `\\${character}`);
  const title = resource.mediaMime ? ` "${markdownMediaTitle(resource.mediaMime)}"` : '';
  return `${resource.image ? '!' : ''}[${label}](mosaicmind-resource:${resource.id}${title})`;
}
