import { describe, it, expect } from 'vitest';
import { factsFromEco } from '../src/core/facts.js';
import { analyzePage } from '../src/core/staleness.js';
import { ecoDescription, PAGES, ECOS } from '../src/seed/plant.js';
import { withDecisions, readiness, pagesNeedingTasks, revisionTaskDescription, findingId } from '../src/core/review.js';
import { adfText } from '../src/core/adf.js';

const facts = factsFromEco({ summary: ECOS[0].summary, descriptionAdf: ecoDescription(ECOS[0]) });
const analysis = { pages: PAGES.map((p) => analyzePage({ ...p, id: p.slug }, facts)).filter((p) => p.findings.length) };

describe('review model', () => {
  it('includes stale findings by default and leaves review findings pending', () => {
    const pages = withDecisions(analysis);
    const all = pages.flatMap((p) => p.findings);
    expect(all.filter((f) => f.bucket === 'stale').every((f) => f.decision === 'include')).toBe(true);
    expect(all.filter((f) => f.bucket === 'review').every((f) => f.decision === null)).toBe(true);
    expect(all.filter((f) => f.bucket === 'mention').every((f) => !f.actionable)).toBe(true);
    expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
  });

  it('is not ready while decisions are pending, then needs tasks, then tasks done', () => {
    let pages = withDecisions(analysis);
    const pending = pages.flatMap((p) => p.findings).filter((f) => f.actionable && !f.decision);
    expect(readiness(pages).pending).toBe(pending.length);
    expect(readiness(pages).ready).toBe(false);

    const decisions = Object.fromEntries(pending.map((f) => [f.id, { decision: 'skip', reason: 'not-applicable' }]));
    pages = withDecisions(analysis, decisions);
    const r = readiness(pages);
    expect(r.pending).toBe(0);
    expect(r.tasksMissing).toBe(r.pagesToUpdate);

    const todo = pagesNeedingTasks(pages);
    expect(todo.length).toBe(r.pagesToUpdate);
    const tasks = Object.fromEntries(todo.map((p, i) => [p.pageId, { key: `ECO-${10 + i}` }]));
    expect(pagesNeedingTasks(pages, tasks)).toEqual([]);
    expect(readiness(pages, tasks).ready).toBe(false);
    expect(readiness(pages, tasks, new Set(Object.values(tasks).map((t) => t.key))).ready).toBe(true);
  });

  it('skipping every finding on a page removes it from the task list', () => {
    const page = withDecisions(analysis).find((p) => p.findings.some((f) => f.bucket === 'stale'));
    const decisions = Object.fromEntries(
      page.findings.filter((f) => f.actionable).map((f) => [f.id, { decision: 'skip', reason: 'different-equipment' }]),
    );
    const todo = pagesNeedingTasks(withDecisions(analysis, decisions));
    expect(todo.some((p) => p.pageId === page.pageId)).toBe(false);
  });

  it('writes a task description with the change and the suggested edits', () => {
    const [page] = pagesNeedingTasks(withDecisions(analysis));
    const text = adfText(revisionTaskDescription({ ecoKey: 'ECO-1', facts, page, pageUrl: 'https://x/wiki/p' }));
    expect(text).toContain('ECO-1 changes FL-208 torque');
    expect(text).toContain('14 Nm');
    expect(findingId('p', { unitId: 'u1', entity: 'FL-208', parameter: 'torque' })).toBe('p:u1:FL-208:torque');
  });
});
