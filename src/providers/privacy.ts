import { ProviderError, requireUploadConfirmation } from './errors';
import type { CostEstimate, PrivacyContext } from './types';

export interface UploadDisclosure {
  materialSummary: string;
  materialCount?: number;
  materialBytes?: number;
  estimatedCost: CostEstimate;
  privacyNotice: string;
}

export function createUploadDisclosure(privacy: PrivacyContext, estimatedCost: CostEstimate): UploadDisclosure {
  return {
    materialSummary: privacy.materialSummary,
    ...(privacy.materialCount === undefined ? {} : { materialCount: privacy.materialCount }),
    ...(privacy.materialBytes === undefined ? {} : { materialBytes: privacy.materialBytes }),
    estimatedCost,
    privacyNotice: '素材将发送至所选 AI Provider 处理，Provider 可能按其政策保留或处理数据。请确认素材不含不应上传的敏感信息。',
  };
}

export function confirmCloudOperation(privacy: PrivacyContext, confirmed: boolean): PrivacyContext {
  if (privacy.neverUpload) throw new ProviderError('never_upload_project', '此项目设置为“永不上传”。');
  if (!confirmed) throw new ProviderError('privacy_confirmation_required', '未确认素材范围、预计费用和隐私提示，已阻止上传。');
  return { ...privacy, userConfirmed: true };
}

export function assertCloudOperation(privacy: PrivacyContext): void { requireUploadConfirmation({ privacy }); }
