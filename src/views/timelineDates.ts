import type { ExplorerTimelineEvent } from '../domain/explorer';

export type Granularity = 'day' | 'month' | 'year';
export function dateBucket(event: ExplorerTimelineEvent, granularity: Granularity): string {
  const date = new Date(event.occurredAt);
  if (granularity === 'year') return `${date.getFullYear()}`;
  if (granularity === 'month') return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  return date.toISOString().slice(0, 10);
}

export function localDate(value: string): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
