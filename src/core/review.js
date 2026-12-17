/**
 * Review model: the human decisions on top of an analysis.
 *
 *   decisions: { [findingId]: { decision: 'include' | 'skip', reason?, by, at } }
 *   tasks:     { [pageId]: { key, createdAt } }
 *
 * Stale findings default to Include; needs-review findings wait for a
 * decision. Mention-only and up-to-date findings are informational.
 */
import { doc, heading, paragraph, bulletList } from './adf.js';

export const SKIP_REASONS = [
  { value: 'different-equipment', label: 'Different equipment' },
  { value: 'not-applicable', label: 'Not applicable (history, validation record)' },
  { value: 'handled-elsewhere', label: 'Handled in another change' },
  { value: 'other', label: 'Other' },
];

const ACTIONABLE = new Set(['stale', 'review']);

/** Stable id for a finding: page, unit, and which fact it is about. */
export const findingId = (pageId, f) => `${pageId}:${f.unitId}:${f.entity}:${f.parameter}`;

/** Attach ids and the effective decision to every actionable finding. */
export function withDecisions(analysis, decisions = {}) {
  return (analysis?.pages || []).map((page) => ({
    ...page,
    findings: (page.findings || []).map((f) => {
      const id = findingId(page.pageId, f);
      const stored = decisions[id];
      const decision = stored?.decision ?? (f.bucket === 'stale' ? 'include' : null);
      return {
        ...f,
        id,
        actionable: ACTIONABLE.has(f.bucket),
        decision,
        reason: stored?.reason ?? null,
        source: stored?.source ?? null,
        by: stored?.by ?? null,
        decidedAt: stored?.at ?? null,
      };
    }),
  }));
}

/**
 * Readiness of the change:
 *   pending   actionable findings without a decision
 *   pages     pages with at least one included finding
 *   tasks     of those, how many have a revision task, and how many are done
 */
export function readiness(pages, tasks = {}, doneKeys = new Set()) {
  let pending = 0;
  const includedPages = [];
  for (const page of pages) {
    const actionable = page.findings.filter((f) => f.actionable);
    pending += actionable.filter((f) => !f.decision).length;
    if (actionable.some((f) => f.decision === 'include')) includedPages.push(page.pageId);
  }
  const withTask = includedPages.filter((id) => tasks[id]);
  const done = withTask.filter((id) => doneKeys.has(tasks[id].key));
  const ready = pending === 0 && includedPages.length === done.length;
  return {
    // Only tasks of pages that still need updating count; a page whose
    // findings were all skipped later no longer holds the release.
    taskKeys: withTask.map((id) => tasks[id].key),
    // What the gate re-checks on each page once its task is closed.
    taskPages: withTask.map((id) => {
      const page = pages.find((p) => p.pageId === id);
      const lines = page.findings.filter((f) => f.actionable);
      return {
        pageId: id,
        title: page.title,
        taskKey: tasks[id].key,
        included: lines.filter((f) => f.decision === 'include').map((f) => f.text),
        skipped: lines.filter((f) => f.decision === 'skip').map((f) => f.text),
      };
    }),
    pending,
    pagesToUpdate: includedPages.length,
    tasksCreated: withTask.length,
    tasksDone: done.length,
    tasksMissing: includedPages.length - withTask.length,
    ready,
  };
}

/** Pages that need a revision task: included findings and no task yet. */
export function pagesNeedingTasks(pages, tasks = {}) {
  return pages
    .filter((page) => !tasks[page.pageId])
    .map((page) => ({ ...page, findings: page.findings.filter((f) => f.actionable && f.decision === 'include') }))
    .filter((page) => page.findings.length > 0);
}

/** ADF description of a revision task. */
export function revisionTaskDescription({ ecoKey, facts, page, pageUrl }) {
  const changes = (facts || []).map((f) => `${f.entity} ${f.parameter}: ${f.from.raw} → ${f.to.raw}`);
  const sections = page.findings.map((f) =>
    f.suggestion
      ? `${f.label}: "${f.text}" → "${f.suggestion}"`
      : `${f.label}: "${f.text}" (review and update by hand)`,
  );
  return doc(
    paragraph(`${ecoKey} changes ${changes.join('; ')}.`),
    paragraph(`The page "${page.title}" still states the old value in these sections:`),
    bulletList(...sections),
    heading(4, 'Page'),
    linkParagraph(page.title, pageUrl),
    paragraph('Created by Change Ripple. Close this task once the page is updated; Change Ripple re-checks the page.'),
  );
}

function linkParagraph(textValue, href) {
  if (!href) return paragraph(textValue);
  return { type: 'paragraph', content: [{ type: 'text', text: textValue, marks: [{ type: 'link', attrs: { href } }] }] };
}

/**
 * Skip state of one page: skipped when it has actionable findings and every
 * one of them is skipped. Returns { skipped, reason, source, by, at } or null.
 */
export function pageSkipState(page) {
  const actionable = (page?.findings || []).filter((f) => f.actionable);
  if (!actionable.length || !actionable.every((f) => f.decision === 'skip')) return null;
  // An engineer's skip and an owner's skip look the same on the badge.
  const latest = [...actionable].sort((a, b) => String(b.decidedAt || '').localeCompare(String(a.decidedAt || '')))[0];
  return { skipped: true, reason: latest.reason, source: latest.source || 'engineer', by: latest.by || null, at: latest.decidedAt || null };
}

/**
 * Apply a page owner's dismissal (made from Confluence) to the findings of
 * that page, unless an engineer decided on them later. Returns the updated
 * decisions and whether anything changed.
 */
export function applyOwnerSkip(page, decisions, ownerSkip) {
  if (!ownerSkip?.at) return { decisions, changed: false };
  const out = { ...decisions };
  let changed = false;
  if (ownerSkip.undone) {
    // Owner took back "not needed": drop the skips that came from them.
    for (const f of page.findings.filter((x) => x.actionable)) {
      const current = out[f.id];
      if (current?.source === 'page-owner' && String(current.at || '') < ownerSkip.at) {
        delete out[f.id];
        changed = true;
      }
    }
    return { decisions: out, changed };
  }
  for (const f of page.findings.filter((x) => x.actionable)) {
    const current = out[f.id];
    if (current && String(current.at || '') >= ownerSkip.at) continue;
    if (current?.decision === 'skip' && current.source === 'page-owner') continue;
    out[f.id] = { decision: 'skip', reason: ownerSkip.reason, by: ownerSkip.by, at: ownerSkip.at, source: 'page-owner' };
    changed = true;
  }
  return { decisions: out, changed };
}
