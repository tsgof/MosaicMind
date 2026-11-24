export const externalFailure = (value: unknown) => typeof value === 'string' ? value : value instanceof Error ? value.message : '操作失败，草稿未丢弃。';
