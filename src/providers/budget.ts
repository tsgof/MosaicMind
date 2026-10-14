import { ProviderError } from './errors';
import type { AIProvider, BudgetPolicy, BudgetStrategy, CostEstimate, ProviderModelConfig, Usage, UsageRecord } from './types';

export const strategyModelPreference: Record<BudgetStrategy, BudgetStrategy[]> = {
  economy: ['economy', 'balanced', 'quality'],
  balanced: ['balanced', 'economy', 'quality'],
  quality: ['quality', 'balanced', 'economy'],
};

export function estimateCost(pricing: ProviderModelConfig['pricing'], usage: Pick<Usage, 'inputTokens' | 'outputTokens'>): number {
  if (!pricing) return 0;
  return (usage.inputTokens * pricing.inputPerMillion + usage.outputTokens * pricing.outputPerMillion) / 1_000_000;
}

export function selectModel(models: ProviderModelConfig[], strategy: BudgetStrategy, capability: ProviderModelConfig['capabilities'][number]): ProviderModelConfig {
  const available = models.filter(model => model.capabilities.includes(capability));
  if (!available[0]) throw new ProviderError('unsupported_capability', `没有配置支持 ${capability} 的模型。`);
  const wanted = strategyModelPreference[strategy];
  for (const tier of wanted) {
    const model = available.find(candidate => candidate.id.toLowerCase().includes(tier));
    if (model) return model;
  }
  return available[0];
}

export class UsageLedger {
  private readonly records: UsageRecord[] = [];

  record(record: UsageRecord): void { this.records.push({ ...record }); }

  monthlyTotal(now = new Date()): number {
    const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    return this.records.filter(record => record.createdAt.slice(0, 7) === month).reduce((total, record) => total + record.cost, 0);
  }

  all(): UsageRecord[] { return this.records.map(record => ({ ...record })); }
}

export class BudgetManager {
  constructor(private readonly policy: BudgetPolicy, private readonly ledger: UsageLedger) {}

  check(estimate: CostEstimate): void {
    assertBudget(this.policy, estimate, this.ledger.monthlyTotal());
  }

  record(record: UsageRecord): void {
    this.ledger.record(record);
  }

  usage(): { monthlyUsed: number; monthlyBudget: number; perRequestBudget: number } {
    return { monthlyUsed: this.ledger.monthlyTotal(), monthlyBudget: this.policy.monthlyBudget, perRequestBudget: this.policy.perRequestBudget };
  }
}

export function assertBudget(policy: BudgetPolicy, estimate: CostEstimate, monthlyUsed: number): void {
  if (estimate.pricingAvailable && estimate.amount > policy.perRequestBudget) {
    throw new ProviderError('budget_exceeded', `本次预计费用 $${estimate.amount.toFixed(4)} 超过单次预算 $${policy.perRequestBudget.toFixed(2)}。`);
  }
  if (estimate.pricingAvailable && monthlyUsed + estimate.amount > policy.monthlyBudget) {
    throw new ProviderError('budget_exceeded', `本月预计费用将达到 $${(monthlyUsed + estimate.amount).toFixed(4)}，超过月度预算 $${policy.monthlyBudget.toFixed(2)}。`);
  }
}

export function estimateForProvider(provider: AIProvider, model: string, usage: Pick<Usage, 'inputTokens' | 'outputTokens'>): CostEstimate {
  return provider.estimateCost(model, usage);
}
