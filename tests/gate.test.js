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

describe('closed tasks are verified against the page', async () => {
  const { unfixedLines, unfixedMessage } = await import('../src/core/gate.js');
  const { doc, paragraph } = await import('../src/core/adf.js');
  const facts = [{ entity: 'FL-208', parameter: 'torque', from: { number: 12, unit: 'nm', raw: '12 Nm' }, to: { number: 14, unit: 'nm', raw: '14 Nm' }, groups: [] }];
  const page = (...lines) => ({ id: 'p', title: 'SOP', adf: doc(...lines.map(paragraph)) });
  const taskPage = (over = {}) => ({ pageId: 'p', title: 'SOP', taskKey: 'ECO-9', included: [], skipped: [], ...over });

  it('passes a page that now states the new value', () => {
    expect(unfixedLines(page('Torque FL-208 bolts to 14 Nm.'), facts, taskPage())).toEqual([]);
  });

  it('flags a line still stating the old value', () => {
    expect(unfixedLines(page('Torque FL-208 bolts to 12 Nm.'), facts, taskPage())).toEqual(['Torque FL-208 bolts to 12 Nm.']);
  });

  it('ignores a line someone skipped', () => {
    const line = 'Torque FL-208 bolts to 12 Nm.';
    expect(unfixedLines(page(line), facts, taskPage({ skipped: [line] }))).toEqual([]);
  });

  it('holds an included needs-review line that was left unchanged', () => {
    const line = 'All Line 2 flanges incl. FL-208: 12 Nm, between 10 and 14 Nm';
    expect(unfixedLines(page(line), facts, taskPage({ included: [line] }))).toEqual([line]);
  });

  it('fails safe when the page cannot be read', () => {
    expect(unfixedLines(null, facts, taskPage())).toHaveLength(1);
  });

  it('names the task, the page and the line', () => {
    const msg = unfixedMessage([{ taskPage: taskPage(), lines: ['a', 'b'] }]);
    expect(msg).toBe('Change Ripple: ECO-9 is closed, but "SOP" still says: "a" (+1 more). Update the page, or skip that line in the Change Ripple panel.');
  });
});

describe('page owner said not needed', async () => {
  const { unfixedLines } = await import('../src/core/gate.js');
  const { doc, paragraph } = await import('../src/core/adf.js');
  const facts = [{ entity: 'FL-208', parameter: 'torque', from: { number: 12, unit: 'nm', raw: '12 Nm' }, to: { number: 14, unit: 'nm', raw: '14 Nm' }, groups: [] }];
  const page = { id: 'p', title: 'Card', adf: doc(paragraph('Torque FL-208 bolts to 12 Nm.')) };
  const taskPage = { pageId: 'p', title: 'Card', taskKey: 'ECO-3', included: ['Torque FL-208 bolts to 12 Nm.'], skipped: [] };

  it('does not hold the release for a page its owner dismissed', () => {
    expect(unfixedLines(page, facts, taskPage, { reason: 'different-equipment', source: 'page-owner' })).toEqual([]);
  });

  it('holds it again once the owner undoes the dismissal', () => {
    expect(unfixedLines(page, facts, taskPage, { undone: true, source: 'page-owner' })).toHaveLength(1);
  });
});
