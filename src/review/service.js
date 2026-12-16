/**
 * Review service shared by the Jira panel and the Rovo agent:
 * cached analysis per change and revision-task creation.
 *
 * KVS keys: analysis:<KEY>, decisions:<KEY>, tasks:<KEY>
 */
import { kvs } from '@forge/kvs';
import { jira, confluence } from '../atlassian/client.js';
import { analyzeChange } from '../actions/analyze.js';
import { withDecisions, pagesNeedingTasks, revisionTaskDescription, readiness } from '../core/review.js';
import { readinessSnapshot } from '../core/gate.js';
import { pageStatus } from '../core/staleness.js';

/** Content property on affected Confluence pages, read by the byline badge. */
export const PAGE_PROPERTY = 'change-ripple-ecos-7f3c';
import { logLine, logError, since } from '../core/log.js';

export async function loadAnalysis(issueKey, refresh) {
  if (!refresh) {
    const cached = await kvs.get(`analysis:${issueKey}`);
    if (cached) return cached;
  }
  const start = Date.now();
  const result = await analyzeChange(issueKey);
  const stored = { ...result, analyzedAt: new Date().toISOString() };
  if (result.pages) {
    await kvs.set(`analysis:${issueKey}`, stored);
    await markPages(issueKey, stored).catch((e) => logError('page-marker', e, { eco: issueKey }));
  }
  await saveReadiness(issueKey, stored);
  logLine('review-analyze', {
    eco: issueKey,
    status: result.status ?? 'ok',
    candidates: result.candidates?.total,
    scanned: result.pagesScanned,
    truncated: result.candidates?.truncated || undefined,
    pages: result.pages?.length,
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
    readinessSnapshot({ readiness: readiness(pages, tasks), tasks, analyzedAt: current.analyzedAt }),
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
  for (const page of affected) {
    const existing = await confluence.getPageProperty(page.pageId, PAGE_PROPERTY);
    const ecos = { ...(existing?.value?.ecos || {}) };
    ecos[issueKey] = {
      summary: analysis.summary,
      facts: analysis.facts.map(({ entity, parameter, from, to, groups, aliases }) => ({ entity, parameter, from, to, groups, aliases })),
      analyzedAt: analysis.analyzedAt,
    };
    await confluence.setPageProperty(page.pageId, PAGE_PROPERTY, { ecos });
  }
  logLine('page-marker', { eco: issueKey, pages: affected.length });
}
