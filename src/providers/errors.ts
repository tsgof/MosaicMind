export type ProviderErrorCode =
  | 'invalid_request'
  | 'unsupported_capability'
  | 'credential_missing'
  | 'unauthorized'
  | 'network'
  | 'rate_limit'
  | 'timeout'
  | 'insufficient_balance'
  | 'privacy_confirmation_required'
  | 'never_upload_project'
  | 'budget_exceeded'
  | 'provider_error';

export class ProviderError extends Error {
  constructor(
    public readonly code: ProviderErrorCode,
    message: string,
    public readonly status?: number,
    public override readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export function providerErrorForStatus(status: number, body?: string): ProviderError {
  const detail = body?.slice(0, 240);
  if (status === 401 || status === 403) return new ProviderError('unauthorized', 'AI Provider API Key 无效或无权限。', status);
  if (status === 429) return new ProviderError('rate_limit', 'AI Provider 请求过于频繁，请稍后重试。', status);
  if (status === 402 || /insufficient|余额|balance|quota/i.test(body ?? '')) {
    return new ProviderError('insufficient_balance', 'AI Provider 余额或配额不足，请检查账户。', status);
  }
  return new ProviderError('provider_error', detail ? `AI Provider 返回错误：${detail}` : 'AI Provider 返回了错误。', status);
}

export function requireUploadConfirmation(context: { privacy?: { neverUpload?: boolean; userConfirmed: boolean } }): void {
  if (context.privacy?.neverUpload) throw new ProviderError('never_upload_project', '此项目设置为“永不上传”，无法使用云端 AI。');
  if (context.privacy?.userConfirmed !== true) throw new ProviderError('privacy_confirmation_required', '上传前必须确认素材范围、预计费用和隐私提示。');
}
