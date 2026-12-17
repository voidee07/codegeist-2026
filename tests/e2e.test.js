/**
 * End-to-end: the real app code (actions, panel, gate, trigger, byline)
 * against an in-memory Jira + Confluence (tests/fake/atlassian.js).
 *
 * Follows the user journey: Priya seeds and analyses a change, decides,
 * creates tasks; Marco dismisses or fixes pages in Confluence; Quality
 * tries to release. Steps share state and run in order.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';

const env = vi.hoisted(() => ({ site: null, kvs: null }));

vi.mock('@forge/api', async () => {
  const { route } = await import('./fake/atlassian.js');
  const client = {
    requestJira: (path, options) => env.site.handle('jira', path, options),
    requestConfluence: (path, options) => env.site.handle('confluence', path, options),
  };
  return { default: { asUser: () => client, asApp: () => client }, route };
});
vi.mock('@forge/kvs', () => ({ kvs: new Proxy({}, { get: (_, k) => env.kvs.kvs[k] }) }));
vi.mock('@forge/resolver', () => ({ makeResolver: (handlers) => handlers }));
vi.mock('@forge/llm', () => ({ chat: () => { throw new Error('LLM must not be called'); } }));

const app = await import('../src/index.js');
const { createFakeSite, createFakeKvs } = await import('./fake/atlassian.js');
const { PAGE_PROPERTY } = await import('../src/review/service.js');

const priya = { principal: { accountId: 'priya' } };
const panelCtx = (key) => ({ extension: { issue: { key }, project: { key: 'ECO' } }, accountId: 'priya' });
const bylineCtx = (pageId) => ({ extension: { content: { id: pageId } }, accountId: 'marco' });

const panel = (name, key, payload = {}) => app.panelHandler[name]({ payload, context: panelCtx(key) });
const byline = (title) => app.bylineHandler.getPageChanges({ context: bylineCtx(env.site.page(title).id) });
const badge = async (title) => (await app.bylineProperties({ extension: { content: { id: env.site.page(title).id } } })).title;
const gate = (key) => app.validateRelease({ issue: { key } });
const findingsOn = (view, title) => view.pages.find((p) => p.title === title)?.findings || [];

const SOP017 = 'SOP-017 Flange assembly (FL-208)';
const WI = 'WI-Line2 Assembly torque table';
const SOP022 = 'SOP-022 Line 2 flange inspection';
const HANDOVER = 'Shift handover notes Line 2';
const TOOLCARD = 'Torque wrench card FL-208 (US tooling)';
const TRAINING = 'Training: Torque basics';

beforeAll(() => {
  env.site = createFakeSite();
  env.kvs = createFakeKvs();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('e2e: assembly plant, ECO-1 torque change', () => {
  it('1. seeds the assembly plant once, idempotently', async () => {
    const first = await app.loadDemoPlant({ profile: 'assembly' }, priya);
    expect(first.status).toBe('ok');
    expect(first.ecoKeys).toEqual(['ECO-1', 'ECO-2']);
    expect(env.site.state.pages).toHaveLength(10);
    const again = await app.loadDemoPlant({ profile: 'assembly' }, priya);
    expect(again.created).toEqual([]);
    expect(env.site.state.pages).toHaveLength(10);
  });

  it('2. the release gate blocks a change that was never analysed', async () => {
    const r = await gate('ECO-1');
    expect(r.result).toBe(false);
    expect(r.errorMessage).toMatch(/not been analysed/);
  });

  it('3. the agent finds stale steps, rows, alias and converted-unit pages', async () => {
    const r = await app.analyzeChangeImpact({ ecoKey: 'eco-1' });
    const byTitle = Object.fromEntries(r.documents.map((d) => [d.page, d.status]));
    expect(byTitle[SOP017]).toBe('stale');
    expect(byTitle[WI]).toBe('stale');
    expect(byTitle[HANDOVER]).toBe('stale'); // "Flange 208" via register alias
    expect(byTitle[TOOLCARD]).toBe('stale'); // 8.85 ft-lb
    expect(byTitle[SOP022]).toBe('review');
    expect(byTitle[TRAINING]).toBeUndefined();
    expect(r.relatedEquipment.map((s) => s.tag).sort()).toEqual(['FL-208A', 'FL-305']);
    const wi = r.documents.find((d) => d.page === WI).sections;
    expect(wi.map((s) => s.currentText)).toEqual(['FL-208 | M8 | 12 | TW-3']);
    const card = r.documents.find((d) => d.page === TOOLCARD).sections.find((s) => s.status === 'stale');
    expect(card.suggestedText).toContain('10.33 ft-lb');
  });

  it('4. affected pages show a live badge; unaffected pages do not', async () => {
    expect(await badge(SOP017)).toBe('Outdated by ECO-1');
    expect(await badge(SOP022)).toBe('Check for ECO-1');
    expect(await badge(TRAINING)).toBe('Change Ripple');
    expect(env.site.property(env.site.page(SOP017).id, PAGE_PROPERTY).ecos['ECO-1'].facts[0].entity).toBe('FL-208');
  });

  it('5. the gate blocks while a needs-review finding is undecided', async () => {
    const r = await gate('ECO-1');
    expect(r.result).toBe(false);
    expect(r.errorMessage).toMatch(/need an Include or Skip/);
  });

  it('6. the panel rejects a skip without a valid reason', async () => {
    const view = await panel('getReview', 'ECO-1');
    const [finding] = findingsOn(view, SOP022);
    const bad = await panel('setDecision', 'ECO-1', { findingId: finding.id, decision: 'skip', reason: 'because' });
    expect(bad.status).toBe('error');
  });

  it('7. skipping every finding on a page clears its badge', async () => {
    const view = await panel('getReview', 'ECO-1');
    for (const f of findingsOn(view, SOP022).filter((x) => x.actionable)) {
      await panel('setDecision', 'ECO-1', { findingId: f.id, decision: 'skip', reason: 'not-applicable' });
    }
    expect(await badge(SOP022)).toBe('No changes needed');
    const marker = env.site.property(env.site.page(SOP022).id, PAGE_PROPERTY).ecos['ECO-1'];
    expect(marker.skipped).toMatchObject({ reason: 'not-applicable', source: 'engineer' });
  });

  it('8. un-skipping restores the badge', async () => {
    const view = await panel('getReview', 'ECO-1');
    const [f] = findingsOn(view, SOP022).filter((x) => x.actionable);
    await panel('setDecision', 'ECO-1', { findingId: f.id, decision: 'include' });
    expect(await badge(SOP022)).toBe('Check for ECO-1');
    await panel('setDecision', 'ECO-1', { findingId: f.id, decision: 'skip', reason: 'not-applicable' });
    expect(await badge(SOP022)).toBe('No changes needed');
  });

  it('9. the page owner can mark a page "not needed" from Confluence; Jira imports it', async () => {
    env.site.as('marco');
    const pageId = env.site.page(TOOLCARD).id;
    const after = await app.bylineHandler.setOwnerSkip({ payload: { ecoKey: 'ECO-1', reason: 'different-equipment' }, context: bylineCtx(pageId) });
    expect(after.changes[0].status).toBe('skipped');
    expect(await badge(TOOLCARD)).toBe('No changes needed');

    env.site.as('priya');
    const view = await panel('getReview', 'ECO-1');
    const actionable = findingsOn(view, TOOLCARD).filter((f) => f.actionable);
    expect(actionable.every((f) => f.decision === 'skip' && f.skippedBy === 'page-owner')).toBe(true);
    expect(actionable[0].reason).toBe('different-equipment');
  });

  it('10. the owner can undo; the findings go back to Include', async () => {
    const pageId = env.site.page(TOOLCARD).id;
    await app.bylineHandler.setOwnerSkip({ payload: { ecoKey: 'ECO-1', reason: null }, context: bylineCtx(pageId) });
    expect(await badge(TOOLCARD)).toBe('Outdated by ECO-1');
    const view = await panel('getReview', 'ECO-1');
    const stale = findingsOn(view, TOOLCARD).filter((f) => f.bucket === 'stale');
    expect(stale.every((f) => f.decision === 'include')).toBe(true);
    expect(await badge(TOOLCARD)).toBe('Outdated by ECO-1');
  });

  it('11. an engineer decision made after the owner skip wins', async () => {
    const pageId = env.site.page(TOOLCARD).id;
    await app.bylineHandler.setOwnerSkip({ payload: { ecoKey: 'ECO-1', reason: 'not-applicable' }, context: bylineCtx(pageId) });
    let view = await panel('getReview', 'ECO-1');
    for (const f of findingsOn(view, TOOLCARD).filter((x) => x.actionable)) {
      await panel('setDecision', 'ECO-1', { findingId: f.id, decision: 'include' });
    }
    view = await panel('getReview', 'ECO-1');
    expect(findingsOn(view, TOOLCARD).filter((f) => f.actionable).every((f) => f.decision === 'include')).toBe(true);
    expect(await badge(TOOLCARD)).toBe('Outdated by ECO-1');
  });

  it('12. the agent creates one task per page to update, assigned and linked, once', async () => {
    const r = await app.createRevisionTasksAction({ ecoKey: 'ECO-1' });
    expect(r.status).toBe('ok');
    expect(r.createdFor.map((c) => c.page).sort()).toEqual([HANDOVER, SOP017, TOOLCARD, WI].sort());
    const tasks = env.site.state.issues.filter((i) => r.created.includes(i.key));
    expect(tasks.every((t) => t.assignee === 'priya' && t.labels.includes('ripple-eco-1'))).toBe(true);
    expect(env.site.state.links.filter((l) => l.from === 'ECO-1')).toHaveLength(4);
    const again = await app.createRevisionTasksAction({ ecoKey: 'ECO-1' });
    expect(again.created).toEqual([]);
  });

  it('13. the gate names the open tasks', async () => {
    const r = await gate('ECO-1');
    expect(r.result).toBe(false);
    for (const t of env.site.state.issues.filter((i) => i.labels.includes('ripple-eco-1'))) {
      expect(r.errorMessage).toContain(t.key);
    }
  });

  it('13b. revision tasks themselves pass the gate (same workflow)', async () => {
    const task = env.site.state.issues.find((i) => i.labels.includes('ripple-eco-1'));
    expect(await gate(task.key)).toEqual({ result: true });
  });

  it('14. fixing a page clears its badge live', async () => {
    env.site.editPageText(SOP017, 'to 12 Nm', 'to 14 Nm');
    expect(await badge(SOP017)).toBe('Up to date with changes');
  });

  it('15. a page skipped after its task was created no longer holds the release', async () => {
    const view = await panel('getReview', 'ECO-1');
    for (const f of findingsOn(view, WI).filter((x) => x.actionable)) {
      await panel('setDecision', 'ECO-1', { findingId: f.id, decision: 'skip', reason: 'handled-elsewhere' });
    }
    const wiTask = env.site.state.issues.find((i) => i.summary.includes(WI));
    for (const t of env.site.state.issues.filter((i) => i.labels.includes('ripple-eco-1') && i !== wiTask)) env.site.complete(t.key);
    expect(wiTask.category).toBe('new');
  });

  it('15b. a closed task is not enough: the gate re-reads the page', async () => {
    const r = await gate('ECO-1');
    expect(r.result).toBe(false);
    expect(r.errorMessage).toMatch(/is closed, but "Shift handover notes Line 2" still says: "Flange 208 bolts: torque to 12 Nm/);
    expect(r.errorMessage).toContain(TOOLCARD);
    expect(r.errorMessage).not.toContain(SOP017); // fixed in step 14
  });

  it('15b2. a page owner\'s "not needed" counts at the gate even if nobody opens the panel', async () => {
    const pageId = env.site.page(TOOLCARD).id;
    env.site.as('marco');
    await app.bylineHandler.setOwnerSkip({ payload: { ecoKey: 'ECO-1', reason: 'different-equipment' }, context: bylineCtx(pageId) });
    const r = await gate('ECO-1');
    expect(r.result).toBe(false);
    expect(r.errorMessage).not.toContain(TOOLCARD);
    expect(r.errorMessage).toContain('Shift handover notes Line 2');
    await app.bylineHandler.setOwnerSkip({ payload: { ecoKey: 'ECO-1', reason: null }, context: bylineCtx(pageId) });
    env.site.as('priya');
  });

  it('15c. once the pages really say the new value, the change can be released', async () => {
    env.site.editPageText(HANDOVER, 'torque to 12 Nm', 'torque to 14 Nm');
    env.site.editPageText(TOOLCARD, '8.85 ft-lb', '10.33 ft-lb');
    expect(await gate('ECO-1')).toEqual({ result: true });
  });

  it('16. editing the change table holds the gate; other edits do not', async () => {
    await app.onIssueUpdated({ issue: { key: 'ECO-1' }, changelog: { items: [{ field: 'status' }] } });
    expect((await gate('ECO-1')).result).toBe(true);
    await app.onIssueUpdated({ issue: { key: 'ECO-1' }, changelog: { items: [{ field: 'description' }] } });
    const r = await gate('ECO-1');
    expect(r.result).toBe(false);
    expect(r.errorMessage).toMatch(/edited after/);
  });

  it('17. adding confirmed related equipment widens the change and the next analysis', async () => {
    const r = await app.addEquipmentToChange({ ecoKey: 'ECO-1', equipment: 'FL-305', sameAs: 'FL-208', parameter: 'torque' });
    expect(r.added).toEqual(['FL-305']);
    const view = await panel('getReview', 'ECO-1', { refresh: true });
    expect(view.change).toEqual(['FL-208 torque: 12 Nm → 14 Nm', 'FL-305 torque: 12 Nm → 14 Nm']);
    expect(findingsOn(view, WI).some((f) => f.currentText.startsWith('FL-305') && f.bucket === 'stale')).toBe(true);
    expect(view.relatedEquipment.map((s) => s.tag)).toEqual(['FL-208A']);
    const dup = await app.addEquipmentToChange({ ecoKey: 'ECO-1', equipment: 'fl305', sameAs: 'FL-208' });
    expect(dup.added).toEqual([]);
  });

  it('18. refresh restores edited demo pages and leaves unchanged ones alone', async () => {
    env.site.editPageText(TRAINING, '10 and 25', '8 and 30');
    const before = env.site.page('SOP-009 Pump P-101 start-up').version;
    const r = await app.loadDemoPlant({ profile: 'assembly', refresh: true }, priya);
    expect(r.refreshed).toContain(TRAINING);
    expect(r.refreshed).toContain(SOP017); // the fix from step 14 is reverted to demo content
    expect(env.site.page('SOP-009 Pump P-101 start-up').version).toBe(before);
  });

  it('19. tasks fall back to unassigned when the page owner cannot be assigned', async () => {
    env.site.people.assignable = [];
    await app.analyzeChangeImpact({ ecoKey: 'ECO-2' });
    const r = await app.createRevisionTasksAction({ ecoKey: 'ECO-2' });
    expect(r.created.length).toBeGreaterThan(0);
    expect(env.site.state.issues.filter((i) => r.created.includes(i.key)).every((t) => !t.assignee)).toBe(true);
    env.site.people.assignable = ['priya', 'marco'];
  });

  it('20. explains missing input and unknown changes instead of failing', async () => {
    expect((await app.analyzeChangeImpact({})).status).toBe('need-input');
    expect((await app.analyzeChangeImpact({ ecoKey: 'ECO-99' })).status).toBe('not-found');
    expect((await app.addEquipmentToChange({ ecoKey: 'ECO-1' })).status).toBe('need-input');
  });
});

describe('e2e: pharma plant loads separately', () => {
  const pharma = {};
  it('loads only the pharma profile and analyses the two-parameter change', async () => {
    const seed = await app.loadDemoPlant({ profile: 'pharma' }, priya);
    expect(seed.ecoKeys).toHaveLength(2);
    pharma.temp = seed.ecoKeys[0];
    pharma.press = seed.ecoKeys[1];
    expect(env.site.state.spaces.map((s) => s.key)).toEqual(['PLANT', 'PHARMA']);
    const r = await app.analyzeChangeImpact({ ecoKey: pharma.press });
    expect(r.change).toEqual(['TP-01 force: 12 kN → 14 kN', 'TP-01 speed: 40 rpm → 35 rpm']);
    const status = Object.fromEntries(r.documents.map((d) => [d.page, d.status]));
    expect(status['SOP-PH-210 Tablet compression on TP-01']).toBe('stale');
    expect(status['Press settings matrix']).toBe('stale');
    expect(r.relatedEquipment.map((s) => `${s.tag}:${s.parameter}`).sort()).toEqual(['TP-02:force', 'TP-02:speed']);
  });

  it('flags the °F operator card for the dryer change', async () => {
    const r = await app.analyzeChangeImpact({ ecoKey: pharma.temp });
    expect(r.documents.find((d) => d.page === 'Operator card FBD-01 (US site)')?.status).toBe('stale');
  });
});
