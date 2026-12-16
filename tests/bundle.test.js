import { describe, it, expect, vi } from 'vitest';

vi.mock('@forge/api', () => ({ default: {}, route: () => '' }));
vi.mock('@forge/llm', () => ({ chat: () => { throw new Error('not in tests'); } }));
vi.mock('@forge/kvs', () => ({ kvs: { get: async () => undefined, set: async () => {} } }));

describe('app entry point', () => {
  it('loads and exports every manifest handler', async () => {
    const mod = await import('../src/index.js');
    for (const name of ['analyzeChangeImpact', 'loadDemoPlant', 'panelHandler', 'addEquipmentToChange', 'createRevisionTasksAction', 'validateRelease', 'onIssueUpdated', 'bylineProperties', 'bylineHandler', 'homeHandler']) {
      expect(typeof mod[name]).toBe('function');
    }
  });
});
