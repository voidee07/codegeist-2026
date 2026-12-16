import { describe, it, expect, vi } from 'vitest';

// The actions import @forge/api, which only works inside Forge; stub it.
vi.mock('@forge/api', () => ({ default: {}, route: () => '' }));
vi.mock('@forge/llm', () => ({ chat: () => { throw new Error('not in tests'); } }));

const { resolveIssueKey, evidenceChips } = await import('../src/actions/analyze.js');

describe('resolveIssueKey', () => {
  it('prefers a valid key from the inputs', () => {
    expect(resolveIssueKey({ ecoKey: ' eco-1 ' })).toBe('ECO-1');
  });

  it('falls back to the Jira issue being viewed', () => {
    expect(resolveIssueKey({ ecoKey: 'the torque one', context: { jira: { issueKey: 'ECO-2' } } })).toBe('ECO-2');
  });

  it('returns null when there is no key anywhere', () => {
    expect(resolveIssueKey({})).toBeNull();
  });
});

describe('evidenceChips', () => {
  it('explains a stale finding in plain words', () => {
    const chips = evidenceChips({
      entity: 'FL-208',
      parameter: 'torque',
      from: '12 Nm',
      to: '14 Nm',
      evidence: { entity: 'exact', parameter: true, oldValue: true, newValue: false },
    });
    expect(chips).toEqual(['FL-208 named', 'torque', 'old value 12 Nm']);
  });
});
