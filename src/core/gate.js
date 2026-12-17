import { analyzePage } from './staleness.js';

/**
 * Release gate: may an engineering change move to its released status?
 *
 * Decided from the readiness snapshot the app keeps per change
 * (readiness:<KEY>) plus the live status of its revision tasks.
 */

/** Compact snapshot stored after each analysis, decision or task run. */
export function readinessSnapshot({ status = 'ok', readiness, tasks = {}, analyzedAt, facts = [] }) {
  return {
    status,
    pending: readiness?.pending ?? 0,
    pagesToUpdate: readiness?.pagesToUpdate ?? 0,
    tasksMissing: readiness?.tasksMissing ?? 0,
    taskKeys: readiness?.taskKeys ?? Object.values(tasks).map((t) => t.key),
    taskPages: readiness?.taskPages ?? [],
    facts: facts.map(({ entity, parameter, from, to, groups, aliases }) => ({ entity, parameter, from, to, groups, aliases })),
    analyzedAt: analyzedAt ?? new Date().toISOString(),
    outdated: false,
  };
}

/**
 * A closed task is not proof: re-check the page as it is now. Returns the
 * lines that still state the old value and that nobody skipped: lines that
 * were marked for update and are unchanged, or stale lines not skipped.
 */
export function unfixedLines(page, facts, taskPage, ownerSkip = null) {
  // The page owner said in Confluence that this change does not apply.
  if (ownerSkip && !ownerSkip.undone) return [];
  if (!page) return [`(page ${taskPage.title} could not be read)`];
  const { findings } = analyzePage(page, facts);
  const skipped = new Set(taskPage.skipped || []);
  const included = new Set(taskPage.included || []);
  return [
    ...new Set(
      findings
        .filter((f) => f.bucket === 'stale' || f.bucket === 'review')
        .filter((f) => included.has(f.text) || (f.bucket === 'stale' && !skipped.has(f.text)))
        .map((f) => f.text),
    ),
  ];
}

/** Gate message for pages whose task is closed but whose text is unchanged. */
export function unfixedMessage(results) {
  const parts = results.map(
    ({ taskPage, lines }) => `${taskPage.taskKey} is closed, but "${taskPage.title}" still says: "${lines[0]}"${lines.length > 1 ? ` (+${lines.length - 1} more)` : ''}`,
  );
  return `Change Ripple: ${parts.join('; ')}. Update the page, or skip that line in the Change Ripple panel.`;
}

/**
 * @param snapshot     readiness:<KEY> or undefined
 * @param categories   { TASK-1: 'done' | 'indeterminate' | 'new' }
 * @returns { result: boolean, errorMessage?: string }
 */
export function gateDecision(issueKey, snapshot, categories = {}) {
  const block = (errorMessage) => ({ result: false, errorMessage: `Change Ripple: ${errorMessage}` });

  if (!snapshot) {
    return block(`${issueKey} has not been analysed yet. Open the Change Ripple panel on ${issueKey} (or ask the Change Ripple agent), then try again.`);
  }
  // Not an engineering change (no change table): nothing to gate.
  if (snapshot.status === 'no-change-table') return { result: true };
  if (snapshot.outdated) {
    return block(`${issueKey} was edited after the last analysis. Re-analyse it in the Change Ripple panel, then try again.`);
  }
  if (snapshot.pending > 0) {
    return block(`${snapshot.pending} finding(s) still need an Include or Skip decision in the Change Ripple panel.`);
  }
  if (snapshot.tasksMissing > 0) {
    return block(`${snapshot.tasksMissing} affected page(s) have no revision task yet. Create the revision tasks first.`);
  }
  const open = (snapshot.taskKeys || []).filter((key) => categories[key] !== 'done');
  if (open.length) {
    return block(`revision task(s) still open: ${open.join(', ')}. Update the documents and close the tasks first.`);
  }
  return { result: true };
}
