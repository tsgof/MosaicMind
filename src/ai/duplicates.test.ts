import { describe, expect, it } from 'vitest';
import { suggestDuplicateEntities } from './pipeline';

describe('duplicate entity suggestions', () => {
  it('groups same names and aliases without merging automatically', () => {
    const suggestions = suggestDuplicateEntities([
      { id: 'a', name: '星港', kind: '地点', aliases: ['港口'], description: '', confidence: 1, evidenceIds: [] },
      { id: 'b', name: '港口', kind: '概念', aliases: [], description: '', confidence: 1, evidenceIds: [] },
    ]);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]?.status).toBe('pending');
  });
});
