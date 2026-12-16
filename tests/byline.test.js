import { describe, it, expect } from 'vitest';
import { bylineTitle } from '../src/byline/resolver.js';
import { vi } from 'vitest';

vi.mock('@forge/api', () => ({ default: {}, route: () => '' }));
vi.mock('@forge/llm', () => ({ chat: () => { throw new Error('x'); } }));
vi.mock('@forge/kvs', () => ({ kvs: {} }));

describe('byline title', () => {
  it('names the changes that make the page stale first', () => {
    expect(bylineTitle([{ ecoKey: 'ECO-1', status: 'stale' }, { ecoKey: 'ECO-2', status: 'review' }]).title).toBe('Outdated by ECO-1');
    expect(bylineTitle([{ ecoKey: 'ECO-2', status: 'review' }]).title).toBe('Check for ECO-2');
    expect(bylineTitle([{ ecoKey: 'ECO-1', status: 'up-to-date' }]).title).toBe('Up to date with changes');
    expect(bylineTitle([]).title).toBe('Change Ripple');
  });
});
