import { describe, it, expect } from 'vitest';
import { gateExtensionKey, releaseTransitions, addGate, hasGate } from '../src/core/gateSetup.js';

const statuses = [
  { statusReference: '1', name: 'Open', statusCategory: 'TODO' },
  { statusReference: '3', name: 'Approved', statusCategory: 'IN_PROGRESS' },
  { statusReference: '10', name: 'Done', statusCategory: 'DONE' },
  { statusReference: '11', name: 'Rejected', statusCategory: 'DONE' },
  { statusReference: '12', name: 'Cancelled', statusCategory: 'DONE' },
];
const workflow = () => ({
  transitions: [
    { id: '11', name: 'Start Progress', toStatusReference: '3' },
    { id: '41', name: 'Done', toStatusReference: '10', validators: [] },
    { id: '131', name: 'Reject', toStatusReference: '11' },
    { id: '111', name: 'Stop progress', toStatusReference: '12' },
  ],
});
const KEY = 'ari:cloud:ecosystem::extension/app-1/env-2/static/change-ripple-release-gate';

describe('release gate setup', () => {
  it('derives the validator key from the calling module', () => {
    expect(gateExtensionKey('ari:cloud:ecosystem::extension/app-1/env-2/static/change-ripple-home')).toBe(KEY);
    expect(() => gateExtensionKey('nonsense')).toThrow();
  });

  it('gates only real releases, not Reject or Cancel', () => {
    expect(releaseTransitions(workflow(), statuses).map((t) => t.id)).toEqual(['41']);
  });

  it('adds the validator once, keeping others', () => {
    const wf = workflow();
    wf.transitions[1].validators = [{ ruleKey: 'other', parameters: {} }];
    expect(addGate(wf, statuses, KEY)).toEqual(['Done']);
    expect(wf.transitions[1].validators).toHaveLength(2);
    expect(hasGate(wf.transitions[1], KEY)).toBe(true);
    expect(addGate(wf, statuses, KEY)).toEqual([]);
    expect(wf.transitions[1].validators).toHaveLength(2);
  });
});
