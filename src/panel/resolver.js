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
import { jira, confluence } from '../atlassian/client.js';
import { unfixedLines } from '../core/gate.js';
import { evidenceChips, dedupeSiblings } from '../actions/analyze.js';
import { pageStatus } from '../core/staleness.js';
import { withDecisions, readiness, SKIP_REASONS } from '../core/review.js';
import { logLine, logError } from '../core/log.js';
import { loadAnalysis, createRevisionTasks, saveReadiness, reconcilePages } from '../review/service.js';
import { friendlyWhere, documentOrder } from './view.js';

const handlers = {};

const issueKeyOf = (context) => {
  const key = context?.extension?.issue?.key;
  if (!key) throw new Error('This panel only works on a Jira work item.');
  return key;
};

/** Everything the panel shows. */
async function buildView(issueKey, { refresh = false } = {}) {
  const analysis = await loadAnalysis(issueKey, refresh);
  if (!analysis.pages) return { issueKey, status: analysis.status, message: analysis.message };

  // Pick up "not needed" from page owners in Confluence, sync badges.
  await reconcilePages(issueKey).catch((e) => logError('reconcile', e, { eco: issueKey }));
  const decisions = (await kvs.get(`decisions:${issueKey}`)) || {};
  const tasks = (await kvs.get(`tasks:${issueKey}`)) || {};
  const taskKeys = Object.values(tasks).map((t) => t.key);
  const categories = await jira.statusCategories(taskKeys).catch(() => ({}));
  const doneKeys = new Set(taskKeys.filter((k) => categories[k] === 'done'));

  const pages = withDecisions(analysis, decisions);
  const ready = readiness(pages, tasks, doneKeys);
  // Same check as the release gate: a closed task whose page still says the
  // old value does not count as done.
  const closed = ready.taskPages.filter((t) => doneKeys.has(t.taskKey));
  ready.unfixed = (
    await Promise.all(
      closed.map(async (t) => {
        const page = await confluence.getPage(t.pageId).catch(() => null);
        const lines = unfixedLines(page, analysis.facts, t);
        return lines.length ? { taskKey: t.taskKey, title: t.title, line: lines[0], more: lines.length - 1 } : null;
      }),
    )
  ).filter(Boolean);
  if (ready.unfixed.length) ready.ready = false;
  // Analyses cached before the release gate existed have no snapshot yet.
  if (!(await kvs.get(`readiness:${issueKey}`))) await saveReadiness(issueKey, analysis);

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
        findings: [...p.findings].sort((a, b) => documentOrder(a.id) - documentOrder(b.id)).map((f) => ({
          id: f.id,
          where: friendlyWhere(f.label),
          bucket: f.bucket,
          parameter: f.parameter,
          currentText: f.text,
          suggestedText: f.suggestion,
          chips: evidenceChips(f),
          actionable: f.actionable,
          decision: f.decision,
          reason: f.reason,
          skippedBy: f.decision === 'skip' ? f.source || 'engineer' : null,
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
  await saveReadiness(issueKey);
  // Clear or restore the Confluence badge for that page.
  await reconcilePages(issueKey, { pageIds: [findingId.split(':')[0]] }).catch((e) =>
    logError('reconcile', e, { eco: issueKey }),
  );
  logLine('panel-decision', { eco: issueKey, decision: decision ?? 'reset', reason });
  return buildView(issueKey);
};

handlers.createRevisionTasks = async ({ context }) => {
  const issueKey = issueKeyOf(context);
  const result = await createRevisionTasks(issueKey, context.extension.project?.key);
  if (result.status !== 'ok') return { issueKey, status: result.status, message: result.message };
  const view = await buildView(issueKey);
  return { ...view, created: result.created, failed: result.failed };
};

export const panelHandler = makeResolver(handlers);
