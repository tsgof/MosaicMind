// Exact grammar, no URL normalization, path resolving or regex replacement of Markdown source.
export function resourceId(value: string): string | null {
  return /^mosaicmind-resource:([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.exec(value)?.[1] ?? null;
}
