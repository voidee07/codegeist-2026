/**
 * Review service shared by the Jira panel and the Rovo agent:
 * cached analysis per change and revision-task creation.
 *
 * KVS keys: analysis:<KEY>, decisions:<KEY>, tasks:<KEY>
 */
import { kvs } from '@forge/kvs';
import { jira } from '../atlassian/client.js';
import { analyzeChange } from '../actions/analyze.js';
import { withDecisions, pagesNeedingTasks, revisionTaskDescription } from '../core/review.js';
import { logLine, logError, since } from '../core/log.js';

export async function loadAnalysis(issueKey, refresh) {
  if (!refresh) {
    const cached = await kvs.get(`analysis:${issueKey}`);
    if (cached) return cached;
  }
  const start = Date.now();
  const result = await analyzeChange(issueKey);
  const stored = { ...result, analyzedAt: new Date().toISOString() };
  if (result.pages) await kvs.set(`analysis:${issueKey}`, stored);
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
