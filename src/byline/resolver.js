/**
 * Confluence byline badge: "Outdated by ECO-1" on pages an engineering
 * change made stale, re-checked live against the current page version, so
 * the badge clears as soon as the owner fixes the page.
 *
 * The change facts come from a content property the Jira side writes
 * (Forge storage is not shared between Jira and Confluence).
 */
import { makeResolver } from '@forge/resolver';
import { confluence } from '../atlassian/client.js';
import { analyzePage, pageStatus } from '../core/staleness.js';
import { PAGE_PROPERTY } from '../review/service.js';
import { SKIP_REASONS } from '../core/review.js';
import { logLine, logError, stopwatch } from '../core/log.js';

/** Live status of the page for every change recorded on it. */
export async function pageChanges(pageId) {
  const t = stopwatch();
  const property = await confluence.getPageProperty(pageId, PAGE_PROPERTY);
  t.lap('marker');
  const ecos = property?.value?.ecos || {};
  if (!Object.keys(ecos).length) return { pageId, changes: [], skipReasons: SKIP_REASONS };
  const page = await confluence.getPage(pageId);
  t.lap('page');
  if (!page) return { pageId, changes: [] };
  const changes = Object.entries(ecos).map(([ecoKey, eco]) => {
    const result = analyzePage(page, eco.facts || []);
    const actionable = result.findings.filter((f) => f.bucket === 'stale' || f.bucket === 'review');
    return {
      ecoKey,
      summary: eco.summary,
      skipped: eco.skipped && !eco.skipped.undone ? eco.skipped : null,
      status: eco.skipped && !eco.skipped.undone ? 'skipped' : actionable.length ? pageStatus(actionable) : 'up-to-date',
      sections: actionable.map((f) => ({ where: f.label, bucket: f.bucket, text: f.text, suggestion: f.suggestion })),
    };
  });
  t.lap('score');
  logLine('badge', { page: pageId, ecos: changes.map((c) => `${c.ecoKey}:${c.status}`), ...t.fields() });
  return { pageId, version: page.version, changes, skipReasons: SKIP_REASONS };
}

export function bylineTitle(changes) {
  const stale = changes.filter((c) => c.status === 'stale');
  const review = changes.filter((c) => c.status === 'review');
  if (stale.length) return { title: `Outdated by ${stale.map((c) => c.ecoKey).join(', ')}`, tooltip: 'Change Ripple: this page still states values an engineering change replaced.' };
  if (review.length) return { title: `Check for ${review.map((c) => c.ecoKey).join(', ')}`, tooltip: 'Change Ripple: a section may need updating for an engineering change.' };
  const skipped = changes.filter((c) => c.status === 'skipped');
  if (skipped.length === changes.length && changes.length) {
    return { title: 'No changes needed', tooltip: `Change Ripple: skipped for ${skipped.map((c) => c.ecoKey).join(', ')}.` };
  }
  if (changes.length) return { title: 'Up to date with changes', tooltip: 'Change Ripple: the page matches every engineering change recorded on it.' };
  return { title: 'Change Ripple', tooltip: 'No engineering changes affect this page.' };
}

/** dynamicProperties handler: title and tooltip of the byline item. */
export async function bylineProperties(payload) {
  try {
    const { changes } = await pageChanges(payload?.extension?.content?.id);
    return bylineTitle(changes);
  } catch (error) {
    logError('byline', error);
    return { title: 'Change Ripple' };
  }
}

/**
 * Page owner marks the page as "no update needed" for a change (or undoes
 * it). Stored on the page's own content property, so it needs permission to
 * edit the page; the Jira side imports it as a Skip on the next view.
 */
export async function setOwnerSkip(pageId, ecoKey, reason, accountId) {
  const property = await confluence.getPageProperty(pageId, PAGE_PROPERTY);
  const ecos = { ...(property?.value?.ecos || {}) };
  if (!ecos[ecoKey]) return { error: `${ecoKey} is not recorded on this page.` };
  if (reason) {
    if (!SKIP_REASONS.some((r) => r.value === reason)) return { error: 'Pick a reason.' };
    ecos[ecoKey] = { ...ecos[ecoKey], skipped: { reason, source: 'page-owner', by: accountId, at: new Date().toISOString() } };
  } else {
    ecos[ecoKey] = { ...ecos[ecoKey], skipped: { source: 'page-owner', undone: true, by: accountId, at: new Date().toISOString() } };
  }
  await confluence.setPageProperty(pageId, PAGE_PROPERTY, { ecos });
  logLine('owner-skip', { eco: ecoKey, page: pageId, reason: reason || 'undo' });
  return pageChanges(pageId);
}

export const bylineHandler = makeResolver({
  setOwnerSkip: async ({ payload, context }) => {
    const pageId = context?.extension?.content?.id;
    try {
      return await setOwnerSkip(pageId, String(payload?.ecoKey || ''), payload?.reason || null, context?.accountId);
    } catch (error) {
      logError('owner-skip', error);
      return { changes: [], error: error.message };
    }
  },
  getPageChanges: async ({ context }) => {
    const pageId = context?.extension?.content?.id;
    if (!pageId) return { changes: [] };
    try {
      return await pageChanges(pageId);
    } catch (error) {
      logError('byline', error);
      return { changes: [], error: error.message };
    }
  },
});
