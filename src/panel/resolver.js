/**
 * Backend for the Jira issue panel.
 *
 * The issue key always comes from the panel's own context (set by Jira, not
 * by the browser), and every Atlassian call runs as the viewing user.
 *
 * Storage (Forge KVS, per installation):
 *   analysis:<KEY>   last analysis result + when it ran
 *   decisions:<KEY>  Include / Skip decisions with reasons
 *   tasks:<KEY>      revision task per Confluence page
 */
// Named import: the package is CommonJS, and its default export does not
// survive ESM bundling ("Resolver is not a constructor" at startup).
import { makeResolver } from '@forge/resolver';
import { kvs } from '@forge/kvs';
import { jira } from '../atlassian/client.js';
import { analyzeChange, evidenceChips, dedupeSiblings } from '../actions/analyze.js';
import { pageStatus } from '../core/staleness.js';
import { withDecisions, readiness, pagesNeedingTasks, revisionTaskDescription, SKIP_REASONS } from '../core/review.js';
import { logLine, logError, since } from '../core/log.js';

const handlers = {};

const issueKeyOf = (context) => {
  const key = context?.extension?.issue?.key;
  if (!key) throw new Error('This panel only works on a Jira work item.');
  return key;
};

async function loadAnalysis(issueKey, refresh) {
  if (!refresh) {
    const cached = await kvs.get(`analysis:${issueKey}`);
    if (cached) return cached;
  }
  const start = Date.now();
  const result = await analyzeChange(issueKey);
  const stored = { ...result, analyzedAt: new Date().toISOString() };
  if (result.pages) await kvs.set(`analysis:${issueKey}`, stored);
  logLine('panel-analyze', {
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

/** Everything the panel shows. */
async function buildView(issueKey, { refresh = false } = {}) {
  const analysis = await loadAnalysis(issueKey, refresh);
  if (!analysis.pages) return { issueKey, status: analysis.status, message: analysis.message };

  const decisions = (await kvs.get(`decisions:${issueKey}`)) || {};
  const tasks = (await kvs.get(`tasks:${issueKey}`)) || {};
  const taskKeys = Object.values(tasks).map((t) => t.key);
  const categories = await jira.statusCategories(taskKeys).catch(() => ({}));
  const doneKeys = new Set(taskKeys.filter((k) => categories[k] === 'done'));

  const pages = withDecisions(analysis, decisions);
  const ready = readiness(pages, tasks, doneKeys);

  return {
    issueKey,
    status: 'ok',
    analyzedAt: analysis.analyzedAt,
    pagesScanned: analysis.pagesScanned,
    change: analysis.facts.map((f) => `${f.entity} ${f.parameter}: ${f.from.raw} → ${f.to.raw}`),
    readiness: ready,
    skipReasons: SKIP_REASONS,
    pages: pages
      .filter((p) => p.findings.length)
      .map((p) => ({
        pageId: p.pageId,
        title: p.title,
        url: p.url,
        status: pageStatus(p.findings),
        task: tasks[p.pageId] ? { key: tasks[p.pageId].key, done: doneKeys.has(tasks[p.pageId].key) } : null,
        findings: p.findings.map((f) => ({
          id: f.id,
          where: f.label,
          bucket: f.bucket,
          parameter: f.parameter,
          currentText: f.text,
          suggestedText: f.suggestion,
          chips: evidenceChips(f),
          actionable: f.actionable,
          decision: f.decision,
          reason: f.reason,
          aiCheck: f.aiCheck ?? null,
        })),
      })),
    relatedEquipment: dedupeSiblings(analysis.pages.flatMap((p) => p.siblings.map((s) => ({ ...s, page: p.title })))),
  };
}

handlers.getReview = async ({ payload, context }) => {
  const issueKey = issueKeyOf(context);
  try {
    return await buildView(issueKey, { refresh: Boolean(payload?.refresh) });
  } catch (error) {
    logError('panel', error, { eco: issueKey });
    return { issueKey, status: 'error', message: error.message };
  }
};

handlers.setDecision = async ({ payload, context }) => {
  const issueKey = issueKeyOf(context);
  const { findingId, decision, reason } = payload || {};
  if (!findingId || !['include', 'skip', null].includes(decision ?? null)) {
    return { status: 'error', message: 'Invalid decision.' };
  }
  if (decision === 'skip' && !SKIP_REASONS.some((r) => r.value === reason)) {
    return { status: 'error', message: 'Pick a reason to skip.' };
  }
  const key = `decisions:${issueKey}`;
  const decisions = (await kvs.get(key)) || {};
  if (decision) {
    decisions[findingId] = {
      decision,
      reason: decision === 'skip' ? reason : null,
      by: context.accountId,
      at: new Date().toISOString(),
    };
  } else {
    delete decisions[findingId];
  }
  await kvs.set(key, decisions);
  logLine('panel-decision', { eco: issueKey, decision: decision ?? 'reset', reason });
  return buildView(issueKey);
};

handlers.createRevisionTasks = async ({ context }) => {
  const issueKey = issueKeyOf(context);
  const projectKey = context.extension.project?.key || issueKey.split('-')[0];
  const start = Date.now();

  const analysis = await loadAnalysis(issueKey, false);
  if (!analysis.pages) return { issueKey, status: analysis.status, message: analysis.message };
  const decisions = (await kvs.get(`decisions:${issueKey}`)) || {};
  const tasksKey = `tasks:${issueKey}`;
  const tasks = (await kvs.get(tasksKey)) || {};

  const todo = pagesNeedingTasks(withDecisions(analysis, decisions), tasks);
  const created = [];
  const failed = [];
  for (const page of todo) {
    const fields = {
      projectKey,
      summary: `Update "${page.title}" for ${issueKey}`,
      descriptionAdf: revisionTaskDescription({ ecoKey: issueKey, facts: analysis.facts, page, pageUrl: page.url }),
      labels: ['change-ripple-task', `ripple-${issueKey.toLowerCase()}`],
    };
    try {
      // Assign to the page owner; fall back to unassigned if Jira refuses
      // (owner not assignable in this project).
      const issue = await jira
        .createIssue({ ...fields, assigneeId: page.ownerId })
        .catch(() => jira.createIssue(fields));
      await jira.linkIssues(issueKey, issue.key).catch((e) => logError('panel-link', e, { eco: issueKey }));
      tasks[page.pageId] = { key: issue.key, createdAt: new Date().toISOString() };
      created.push(issue.key);
    } catch (error) {
      logError('panel-task', error, { eco: issueKey });
      failed.push(page.title);
    }
  }
  await kvs.set(tasksKey, tasks);
  logLine('panel-tasks', { eco: issueKey, created, failed: failed.length, ms: since(start) });

  const view = await buildView(issueKey);
  return { ...view, created, failed };
};

export const panelHandler = makeResolver(handlers);
