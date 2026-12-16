import { describe, it, expect } from 'vitest';
import { gateDecision, readinessSnapshot } from '../src/core/gate.js';

const snap = (over = {}) => ({ ...readinessSnapshot({ readiness: { pending: 0, pagesToUpdate: 2, tasksMissing: 0 }, tasks: { a: { key: 'ECO-5' }, b: { key: 'ECO-6' } } }), ...over });

describe('release gate', () => {
  it('blocks a change that was never analysed', () => {
    expect(gateDecision('ECO-1', undefined)).toMatchObject({ result: false });
  });
  it('lets non-engineering changes through', () => {
    expect(gateDecision('ECO-1', { status: 'no-change-table' }).result).toBe(true);
  });
  it('blocks when outdated, undecided or missing tasks', () => {
    expect(gateDecision('ECO-1', snap({ outdated: true })).errorMessage).toMatch(/edited after/);
    expect(gateDecision('ECO-1', snap({ pending: 2 })).errorMessage).toMatch(/2 finding/);
    expect(gateDecision('ECO-1', snap({ tasksMissing: 1 })).errorMessage).toMatch(/no revision task/);
  });
  it('blocks while any revision task is open and names it', () => {
    const r = gateDecision('ECO-1', snap(), { 'ECO-5': 'done', 'ECO-6': 'indeterminate' });
    expect(r.result).toBe(false);
    expect(r.errorMessage).toContain('ECO-6');
    expect(r.errorMessage).not.toContain('ECO-5');
  });
  it('allows release when every task is done', () => {
    expect(gateDecision('ECO-1', snap(), { 'ECO-5': 'done', 'ECO-6': 'done' }).result).toBe(true);
  });
});
