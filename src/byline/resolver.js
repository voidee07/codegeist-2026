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
import { logError } from '../core/log.js';

/** Live status of the page for every change recorded on it. */
export async function pageChanges(pageId) {
  const property = await confluence.getPageProperty(pageId, PAGE_PROPERTY);
  const ecos = property?.value?.ecos || {};
  if (!Object.keys(ecos).length) return { pageId, changes: [] };
  const page = await confluence.getPage(pageId);
  if (!page) return { pageId, changes: [] };
  const changes = Object.entries(ecos).map(([ecoKey, eco]) => {
    const result = analyzePage(page, eco.facts || []);
    const actionable = result.findings.filter((f) => f.bucket === 'stale' || f.bucket === 'review');
    return {
      ecoKey,
      summary: eco.summary,
      status: actionable.length ? pageStatus(actionable) : 'up-to-date',
      sections: actionable.map((f) => ({ where: f.label, bucket: f.bucket, text: f.text, suggestion: f.suggestion })),
    };
  });
  return { pageId, version: page.version, changes };
}

export function bylineTitle(changes) {
  const stale = changes.filter((c) => c.status === 'stale');
  const review = changes.filter((c) => c.status === 'review');
  if (stale.length) return { title: `Outdated by ${stale.map((c) => c.ecoKey).join(', ')}`, tooltip: 'Change Ripple: this page still states values an engineering change replaced.' };
  if (review.length) return { title: `Check for ${review.map((c) => c.ecoKey).join(', ')}`, tooltip: 'Change Ripple: a section may need updating for an engineering change.' };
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

export const bylineHandler = makeResolver({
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
