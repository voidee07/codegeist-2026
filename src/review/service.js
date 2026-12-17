/**
 * Review service shared by the Jira panel and the Rovo agent:
 * cached analysis per change and revision-task creation.
 *
 * KVS keys: analysis:<KEY>, decisions:<KEY>, tasks:<KEY>
 */
import { kvs } from '@forge/kvs';
import { jira, confluence } from '../atlassian/client.js';
import { analyzeChange } from '../actions/analyze.js';
import { withDecisions, pagesNeedingTasks, revisionTaskDescription, readiness, pageSkipState, applyOwnerSkip } from '../core/review.js';
import { readinessSnapshot } from '../core/gate.js';
import { pageStatus } from '../core/staleness.js';
import { logLine, logError, since, stopwatch } from '../core/log.js';

/** Content property on affected Confluence pages, read by the byline badge. */
export const PAGE_PROPERTY = 'change-ripple-ecos-7f3c';

export async function loadAnalysis(issueKey, refresh) {
  if (!refresh) {
    const cached = await kvs.get(`analysis:${issueKey}`);
    if (cached) return cached;
  }
  const start = Date.now();
  const result = await analyzeChange(issueKey);
  const t = stopwatch();
  const stored = { ...result, analyzedAt: new Date().toISOString() };
  if (result.pages) {
    await kvs.set(`analysis:${issueKey}`, stored);
    t.lap('cache');
    await markPages(issueKey, stored).catch((e) => logError('page-marker', e, { eco: issueKey }));
    t.lap('markers');
  }
  await saveReadiness(issueKey, stored);
  t.lap('readiness');
  logLine('review-analyze', {
    eco: issueKey,
    status: result.status ?? 'ok',
    candidates: result.candidates?.total,
    scanned: result.pagesScanned,
    truncated: result.candidates?.truncated || undefined,
    pages: result.pages?.length,
    ...result.timings,
    ...t.fields(),
    ms: since(start),
  });
  return stored;
}


/**
 * One revision task per page with included findings and no task yet,
 * assigned to the page owner and linked to the change. Stale findings are
 * included by default; needs-review findings only once someone includes them.
 */
export async function createRevisionTasks(issueKey, projectKey, { fresh = false } = {}) {
  const start = Date.now();
  const analysis = await loadAnalysis(issueKey, fresh);
  if (!analysis.pages) return { status: analysis.status, message: analysis.message };
  const decisions = (await kvs.get(`decisions:${issueKey}`)) || {};
  const tasksKey = `tasks:${issueKey}`;
  const tasks = (await kvs.get(tasksKey)) || {};

  const pages = withDecisions(analysis, decisions);
  const todo = pagesNeedingTasks(pages, tasks);
  const pendingReview = pages.flatMap((p) => p.findings).filter((f) => f.actionable && !f.decision).length;
  const created = [];
  const failed = [];
  for (const page of todo) {
    const fields = {
      projectKey: projectKey || issueKey.split('-')[0],
      summary: `Update "${page.title}" for ${issueKey}`,
      descriptionAdf: revisionTaskDescription({ ecoKey: issueKey, facts: analysis.facts, page, pageUrl: page.url }),
      labels: ['change-ripple-task', `ripple-${issueKey.toLowerCase()}`],
    };
    try {
      // Assign to the page owner; fall back to unassigned if Jira refuses.
      const issue = await jira
        .createIssue({ ...fields, assigneeId: page.ownerId })
        .catch(() => jira.createIssue(fields));
      await jira.linkIssues(issueKey, issue.key).catch((e) => logError('task-link', e, { eco: issueKey }));
      tasks[page.pageId] = { key: issue.key, createdAt: new Date().toISOString() };
      created.push({ key: issue.key, page: page.title });
    } catch (error) {
      logError('revision-tasks', error, { eco: issueKey });
      failed.push(page.title);
    }
  }
  await kvs.set(tasksKey, tasks);
  await saveReadiness(issueKey, analysis);
  logLine('revision-tasks', { eco: issueKey, created: created.map((c) => c.key), failed: failed.length, ms: since(start) });
  return {
    status: 'ok',
    created: created.map((c) => c.key),
    createdFor: created,
    failed,
    alreadyHadTask: Object.keys(tasks).length - created.length,
    pendingReview,
  };
}

/** Store the gate's readiness snapshot for a change (readiness:<KEY>). */
export async function saveReadiness(issueKey, analysis) {
  const current = analysis ?? (await kvs.get(`analysis:${issueKey}`));
  if (!current) return;
  if (!current.pages) {
    await kvs.set(`readiness:${issueKey}`, readinessSnapshot({ status: current.status, analyzedAt: current.analyzedAt }));
    return;
  }
  const decisions = (await kvs.get(`decisions:${issueKey}`)) || {};
  const tasks = (await kvs.get(`tasks:${issueKey}`)) || {};
  const pages = withDecisions(current, decisions);
  await kvs.set(
    `readiness:${issueKey}`,
    readinessSnapshot({ readiness: readiness(pages, tasks), tasks, analyzedAt: current.analyzedAt, facts: current.facts }),
  );
}

/** The change was edited: drop the cached analysis and hold the gate. */
export async function markOutdated(issueKey) {
  await kvs.delete(`analysis:${issueKey}`);
  const snapshot = await kvs.get(`readiness:${issueKey}`);
  if (snapshot) await kvs.set(`readiness:${issueKey}`, { ...snapshot, outdated: true });
}

/**
 * Record the change on every stale / needs-review page as a content
 * property, so the Confluence byline badge can re-check the page live
 * against the change facts without access to Jira storage.
 */
export async function markPages(issueKey, analysis) {
  const affected = analysis.pages.filter((p) => ['stale', 'review'].includes(pageStatus(p.findings)));
  const facts = analysis.facts.map(({ entity, parameter, from, to, groups, aliases }) => ({ entity, parameter, from, to, groups, aliases }));
  const markOne = async (page) => {
    const existing = await confluence.getPageProperty(page.pageId, PAGE_PROPERTY);
    const ecos = { ...(existing?.value?.ecos || {}) };
    ecos[issueKey] = {
      ...(ecos[issueKey]?.skipped ? { skipped: ecos[issueKey].skipped } : {}),
      summary: analysis.summary,
      facts,
      analyzedAt: analysis.analyzedAt,
    };
    await confluence.setPageProperty(page.pageId, PAGE_PROPERTY, { ecos });
  };
  // Pages are independent: write markers in parallel, 8 at a time; one
  // failing page must not stop the others.
  let failed = 0;
  for (let i = 0; i < affected.length; i += 8) {
    const results = await Promise.allSettled(affected.slice(i, i + 8).map(markOne));
    for (const r of results) if (r.status === 'rejected') (failed += 1), logError('page-marker', r.reason, { eco: issueKey });
  }
  logLine('page-marker', { eco: issueKey, pages: affected.length, failed: failed || undefined });
}

const affectedPages = (pages) => pages.filter((p) => p.findings.some((f) => f.actionable));

/**
 * Keep Jira decisions and Confluence page markers in step, both ways:
 *  1. a page owner's "not needed" from the Confluence badge becomes a Skip
 *     on that page's findings (unless an engineer decided later);
 *  2. a page whose findings are all skipped gets `skipped` on its marker,
 *     so the badge stops saying "Outdated"; un-skipping removes it.
 * Only the pages given (default: every page with actionable findings).
 */
export async function reconcilePages(issueKey, { pageIds } = {}) {
  const analysis = await kvs.get(`analysis:${issueKey}`);
  if (!analysis?.pages) return { changed: false };
  let decisions = (await kvs.get(`decisions:${issueKey}`)) || {};
  let pages = withDecisions(analysis, decisions).filter((p) => !pageIds || pageIds.includes(p.pageId));
  pages = affectedPages(pages);

  const props = await Promise.all(
    pages.map((p) => confluence.getPageProperty(p.pageId, PAGE_PROPERTY).catch(() => null)),
  );

  // 1. Import owner dismissals.
  let imported = 0;
  pages.forEach((page, i) => {
    const entry = props[i]?.value?.ecos?.[issueKey];
    if (entry?.skipped?.source !== 'page-owner') return;
    const result = applyOwnerSkip(page, decisions, entry.skipped);
    if (result.changed) {
      decisions = result.decisions;
      imported += 1;
    }
  });
  if (imported) {
    await kvs.set(`decisions:${issueKey}`, decisions);
    pages = affectedPages(withDecisions(analysis, decisions)).filter((p) => !pageIds || pageIds.includes(p.pageId));
  }

  // 2. Push skip state to the markers.
  let markers = 0;
  for (const [i, page] of pages.entries()) {
    const prop = props[i];
    const ecos = { ...(prop?.value?.ecos || {}) };
    const entry = ecos[issueKey];
    if (!entry) continue;
    const state = pageSkipState(page);
    const keepUndo = !state && entry.skipped?.undone ? entry.skipped : null;
    const want = state ? { reason: state.reason, source: state.source, by: state.by, at: state.at } : keepUndo;
    if (JSON.stringify(entry.skipped ?? null) === JSON.stringify(want)) continue;
    ecos[issueKey] = { ...entry };
    if (want) ecos[issueKey].skipped = want;
    else delete ecos[issueKey].skipped;
    await confluence.setPageProperty(page.pageId, PAGE_PROPERTY, { ecos }).catch((e) => logError('page-marker', e, { eco: issueKey }));
    markers += 1;
  }
  if (imported || markers) {
    await saveReadiness(issueKey);
    logLine('reconcile', { eco: issueKey, ownerSkips: imported, markers });
  }
  return { changed: imported > 0 || markers > 0 };
}
