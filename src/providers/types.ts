export type ProviderCapability = 'chat' | 'image' | 'embeddings' | 'audio' | 'models';

export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface PrivacyContext {
  projectId: string;
  materialSummary: string;
  materialCount?: number;
  materialBytes?: number;
  neverUpload?: boolean;
  userConfirmed: boolean;
}

export interface RequestContext {
  privacy: PrivacyContext;
  budget?: BudgetCheck;
  signal?: AbortSignal;
}

export interface ChatRequest {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  responseFormat?: { type: 'json_object' };
  context: RequestContext;
}

export interface ChatResponse {
  text: string;
  model: string;
  usage: Usage;
  raw?: unknown;
}

export interface ImageInput {
  data: string | Blob;
  mimeType?: string;
  fileName?: string;
}

export interface ImageAnalysisRequest {
  image: ImageInput;
  prompt: string;
  model?: string;
  responseFormat?: { type: 'json_object' };
  context: RequestContext;
}

export interface EmbeddingsRequest {
  input: string[];
  model?: string;
  context: RequestContext;
}

export interface EmbeddingsResponse {
  embeddings: number[][];
  model: string;
  usage: Usage;
}

export interface AudioTranscriptionRequest {
  audio: Blob | ArrayBuffer;
  fileName?: string;
  mimeType?: string;
  model?: string;
  language?: string;
  context: RequestContext;
}

export interface AudioTranscriptionResponse {
  text: string;
  model: string;
  usage: Usage;
  segments?: { text: string; startMs: number }[];
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface ModelInfo {
  id: string;
  ownedBy?: string;
  capabilities?: ProviderCapability[];
}

export interface ProviderPricing {
  inputPerMillion: number;
  outputPerMillion: number;
}

export interface ProviderModelConfig {
  id: string;
  capabilities: ProviderCapability[];
  pricing?: ProviderPricing;
}

export interface ProviderConfig {
  id: string;
  name: string;
  baseUrl: string;
  models: ProviderModelConfig[];
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export interface CostEstimate {
  currency: 'USD';
  inputTokens: number;
  outputTokens: number;
  amount: number;
  model: string;
  pricingAvailable: boolean;
}

export interface HealthStatus {
  ok: boolean;
  latencyMs: number;
  message?: string;
}

export type BudgetStrategy = 'economy' | 'balanced' | 'quality';

export interface BudgetPolicy {
  strategy: BudgetStrategy;
  monthlyBudget: number;
  perRequestBudget: number;
  currency?: 'USD';
}

export interface BudgetCheck {
  estimatedCost: number;
  monthlyUsed: number;
  monthlyBudget: number;
  perRequestBudget: number;
}

export interface UsageRecord {
  id: string;
  projectId: string;
  providerId: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  createdAt: string;
}

export interface CredentialStore {
  get(providerId: string): Promise<string | null>;
  set(providerId: string, apiKey: string): Promise<void>;
  delete(providerId: string): Promise<void>;
  has(providerId: string): Promise<boolean>;
}

export interface AIProvider {
  readonly config: ProviderConfig;
  chat(request: ChatRequest): Promise<ChatResponse>;
  analyzeImage(request: ImageAnalysisRequest): Promise<ChatResponse>;
  createEmbeddings(request: EmbeddingsRequest): Promise<EmbeddingsResponse>;
  transcribeAudio(request: AudioTranscriptionRequest): Promise<AudioTranscriptionResponse>;
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  estimateCost(model: string, usage: Pick<Usage, 'inputTokens' | 'outputTokens'>): CostEstimate;
  healthCheck(signal?: AbortSignal): Promise<HealthStatus>;
}
