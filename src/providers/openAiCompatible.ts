import { ProviderError, providerErrorForStatus, requireUploadConfirmation } from './errors';
import { estimateCost } from './budget';
import type {
  AIProvider, AudioTranscriptionRequest, AudioTranscriptionResponse, ChatRequest, ChatResponse,
  CostEstimate, EmbeddingsRequest, EmbeddingsResponse, HealthStatus, ImageAnalysisRequest,
  ModelInfo, ProviderCapability, ProviderConfig, Usage,
} from './types';
import type { CredentialStore } from './types';

const json = (value: unknown): Record<string, unknown> => value as Record<string, unknown>;

function usageFrom(value: unknown): Usage {
  const record = value && typeof value === 'object' ? json(value) : {};
  const inputTokens = Number(record.prompt_tokens ?? record.input_tokens ?? 0);
  const outputTokens = Number(record.completion_tokens ?? record.output_tokens ?? 0);
  return { inputTokens, outputTokens, totalTokens: Number(record.total_tokens ?? inputTokens + outputTokens) };
}

function extractErrorText(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return undefined;
  const error = json(value).error;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && typeof json(error).message === 'string') return String(json(error).message);
  return undefined;
}

export class OpenAICompatibleProvider implements AIProvider {
  readonly config: ProviderConfig;
  private readonly baseUrl: string;

  constructor(config: ProviderConfig, private readonly credentials: CredentialStore, private readonly fetcher: typeof fetch = fetch) {
    if (!config.id.trim() || !config.baseUrl.trim() || config.models.length === 0) throw new ProviderError('invalid_request', 'Provider 配置无效。');
    this.config = { ...config, baseUrl: config.baseUrl.replace(/\/+$/, '') };
    this.baseUrl = this.config.baseUrl;
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    this.check(request.context, 'chat');
    if (!request.messages.length) throw new ProviderError('invalid_request', '对话内容不能为空。');
    const model = this.model(request.model, 'chat');
    const result = await this.request('/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }, signal: request.context.signal ?? null,
      body: JSON.stringify({ model, messages: request.messages, temperature: request.temperature, max_tokens: request.maxTokens, ...(request.responseFormat ? { response_format: request.responseFormat } : {}) }),
    });
    const body = json(result);
    const choice = Array.isArray(body.choices) ? body.choices[0] : undefined;
    const message = choice && typeof choice === 'object' ? json(json(choice).message) : {};
    const content = typeof message.content === 'string' ? message.content : '';
    if (!content) throw new ProviderError('provider_error', 'AI Provider 未返回对话文本。');
    return { text: content, model: String(body.model ?? model), usage: usageFrom(body.usage), raw: result };
  }

  async analyzeImage(request: ImageAnalysisRequest): Promise<ChatResponse> {
    this.check(request.context, 'image');
    const model = this.model(request.model, 'image');
    const imageUrl = typeof request.image.data === 'string'
      ? (request.image.data.startsWith('data:') ? request.image.data : `data:${request.image.mimeType ?? 'image/jpeg'};base64,${request.image.data}`)
      : await blobDataUrl(request.image.data, request.image.mimeType ?? request.image.data.type ?? 'image/jpeg');
    const result = await this.request('/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }, signal: request.context.signal ?? null,
      body: JSON.stringify({ model, messages: [{ role: 'user', content: [
        { type: 'text', text: request.prompt }, { type: 'image_url', image_url: { url: imageUrl } },
      ] }], ...(request.responseFormat ? { response_format: request.responseFormat } : {}) }),
    });
    const body = json(result);
    const choice = Array.isArray(body.choices) ? body.choices[0] : undefined;
    const message = choice && typeof choice === 'object' ? json(json(choice).message) : {};
    if (typeof message.content !== 'string') throw new ProviderError('provider_error', 'AI Provider 未返回图像分析文本。');
    return { text: message.content, model: String(body.model ?? model), usage: usageFrom(body.usage), raw: result };
  }

  async createEmbeddings(request: EmbeddingsRequest): Promise<EmbeddingsResponse> {
    this.check(request.context, 'embeddings');
    if (!request.input.length) throw new ProviderError('invalid_request', 'Embedding 输入不能为空。');
    const model = this.model(request.model, 'embeddings');
    const result = await this.request('/embeddings', {
      method: 'POST', signal: request.context.signal ?? null,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, input: request.input }),
    });
    const body = json(result);
    const data = Array.isArray(body.data) ? body.data : [];
    const embeddings = data.map(item => {
      if (!item || typeof item !== 'object' || !Array.isArray(json(item).embedding)) throw new ProviderError('provider_error', 'AI Provider 返回的向量格式无效。');
      return (json(item).embedding as unknown[]).map(Number);
    });
    if (embeddings.length !== request.input.length || embeddings.some(vector => vector.some(value => !Number.isFinite(value)))) {
      throw new ProviderError('provider_error', 'AI Provider 返回的向量数量或数值无效。');
    }
    return { embeddings, model: String(body.model ?? model), usage: usageFrom(body.usage) };
  }

  async transcribeAudio(request: AudioTranscriptionRequest): Promise<AudioTranscriptionResponse> {
    this.check(request.context, 'audio');
    const model = this.model(request.model, 'audio');
    const audio = request.audio instanceof Blob ? request.audio : new Blob([request.audio], { type: request.mimeType ?? 'audio/mpeg' });
    const form = new FormData();
    form.append('file', audio, request.fileName ?? 'audio');
    form.append('model', model);
    form.append('response_format', 'verbose_json');
    form.append('timestamp_granularities[]', 'segment');
    if (request.language) form.append('language', request.language);
    const result = await this.request('/audio/transcriptions', { method: 'POST', signal: request.context.signal ?? null, body: form });
    const body = json(result);
    if (typeof body.text !== 'string') throw new ProviderError('provider_error', 'AI Provider 未返回转写文本。');
    const segments = Array.isArray(body.segments) ? body.segments.flatMap(item => {
      if (!item || typeof item !== 'object') return [];
      const record = json(item);
      return typeof record.text === 'string' && typeof record.start === 'number' && record.start >= 0 && Number.isFinite(record.start) ? [{ text: record.text, startMs: Math.round(record.start * 1000) }] : [];
    }) : [];
    return { text: body.text, model: String(body.model ?? model), usage: usageFrom(body.usage), segments };
  }

  async listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    const result = await this.request('/models', { method: 'GET', signal: signal ?? null });
    const data = Array.isArray(json(result).data) ? json(result).data as unknown[] : [];
    return data.flatMap(item => {
      if (!item || typeof item !== 'object' || typeof json(item).id !== 'string') return [];
      const model = this.config.models.find(candidate => candidate.id === json(item).id);
      return [{ id: String(json(item).id), ...(typeof json(item).owned_by === 'string' ? { ownedBy: String(json(item).owned_by) } : {}),
        ...(model?.capabilities ? { capabilities: model.capabilities } : {}) }];
    });
  }

  estimateCost(model: string, usage: Pick<Usage, 'inputTokens' | 'outputTokens'>): CostEstimate {
    const config = this.config.models.find(item => item.id === model);
    return { currency: 'USD', inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
      amount: estimateCost(config?.pricing, usage), model, pricingAvailable: Boolean(config?.pricing) };
  }

  async healthCheck(signal?: AbortSignal): Promise<HealthStatus> {
    const startedAt = Date.now();
    try {
      await this.request('/models', { method: 'GET', signal: signal ?? null });
      return { ok: true, latencyMs: Date.now() - startedAt };
    } catch (error) {
      return { ok: false, latencyMs: Date.now() - startedAt, message: error instanceof Error ? error.message : '连接测试失败。' };
    }
  }

  private model(modelId: string | undefined, capability: ProviderCapability): string {
    const model = modelId ? this.config.models.find(item => item.id === modelId) : this.config.models.find(item => item.capabilities.includes(capability));
    if (!model || !model.capabilities.includes(capability)) throw new ProviderError('unsupported_capability', `未配置支持 ${capability} 的模型。`);
    return model.id;
  }

  private check(context: ChatRequest['context'], capability: ProviderCapability): void {
    requireUploadConfirmation(context);
    this.model(undefined, capability);
    if (context.budget && context.budget.estimatedCost > context.budget.perRequestBudget) {
      throw new ProviderError('budget_exceeded', `预计费用 $${context.budget.estimatedCost.toFixed(4)} 超过单次预算 $${context.budget.perRequestBudget.toFixed(2)}。`);
    }
  }

  private async request(path: string, init: RequestInit): Promise<unknown> {
    const key = await this.credentials.get(this.config.id);
    if (!key) throw new ProviderError('credential_missing', `尚未为 ${this.config.name} 配置 API Key。`);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), this.config.timeoutMs ?? 30_000);
    const onAbort = () => controller.abort(init.signal?.reason);
    init.signal?.addEventListener('abort', onAbort, { once: true });
    if (init.signal?.aborted) onAbort();
    try {
      let response: Response;
      try {
        response = await this.fetcher(`${this.baseUrl}${path}`, {
          ...init, signal: controller.signal,
          headers: { ...this.config.headers, ...init.headers, Authorization: `Bearer ${key}` },
        });
      } catch (error) {
        if (controller.signal.aborted) throw new ProviderError('timeout', 'AI Provider 请求超时或已取消，请重试。', undefined, error);
        throw new ProviderError('network', '无法连接 AI Provider，请检查网络和 Base URL。', undefined, error);
      }
      const text = await response.text();
      let body: unknown;
      try { body = text ? JSON.parse(text) as unknown : {}; }
      catch { body = text; }
      if (!response.ok) throw providerErrorForStatus(response.status, extractErrorText(body));
      return body;
    } finally {
      clearTimeout(timeout);
      init.signal?.removeEventListener('abort', onAbort);
    }
  }
}

async function blobDataUrl(blob: Blob, mimeType: string): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return `data:${mimeType};base64,${btoa(binary)}`;
}
