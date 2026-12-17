/**
 * jira:workflowValidator: blocks the transition it is added to (for
 * example "Implemented") while the change has undecided findings, pages
 * without revision tasks, or open revision tasks.
 *
 * Runs without a user session: reads the readiness snapshot from storage
 * and task statuses as the app. It never reads document content.
 */
import { kvs } from '@forge/kvs';
import { jiraAsApp, confluenceAsApp } from '../atlassian/client.js';
import { factsFromEco } from '../core/facts.js';
import { gateDecision, unfixedLines, unfixedMessage } from '../core/gate.js';
import { logLine, logError } from '../core/log.js';
import { PAGE_PROPERTY } from '../review/service.js';

export async function validateRelease({ issue }) {
  const issueKey = issue?.key;
  try {
    const snapshot = await kvs.get(`readiness:${issueKey}`);
    // The gate guards engineering changes only. Revision tasks and other
    // work items that share the workflow pass untouched.
    if (!snapshot && !(await isEngineeringChange(issueKey))) {
      logLine('release-gate', { eco: issueKey, allowed: true, reason: 'not-a-change' });
      return { result: true };
    }
    const categories = snapshot?.taskKeys?.length ? await jiraAsApp.statusCategories(snapshot.taskKeys) : {};
    const decision = gateDecision(issueKey, snapshot, categories);
    if (decision.result && snapshot?.taskPages?.length) {
      // Every task is closed: check the pages really say the new value now.
      const results = await Promise.all(
        snapshot.taskPages.map(async (taskPage) => {
          const [page, marker] = await Promise.all([
            confluenceAsApp.getPage(taskPage.pageId),
            confluenceAsApp.getPagePropertyValue(taskPage.pageId, PAGE_PROPERTY).catch(() => null),
          ]);
          return { taskPage, lines: unfixedLines(page, snapshot.facts || [], taskPage, marker?.ecos?.[issueKey]?.skipped) };
        }),
      );
      const unfixed = results.filter((r) => r.lines.length);
      if (unfixed.length) {
        logLine('release-gate', { eco: issueKey, allowed: false, unfixed: unfixed.map((r) => r.taskPage.taskKey) });
        return { result: false, errorMessage: unfixedMessage(unfixed) };
      }
    }
    logLine('release-gate', { eco: issueKey, allowed: decision.result, verified: snapshot?.taskPages?.length || undefined });
    return decision;
  } catch (error) {
    logError('release-gate', error, { eco: issueKey });
    // Fail closed: a controlled-document gate must not open on an error.
    return { result: false, errorMessage: `Change Ripple could not check ${issueKey} (${error.message}). Try again.` };
  }
}

/** A work item is a change if it has a change table (and is not one of our tasks). */
async function isEngineeringChange(issueKey) {
  const issue = await jiraAsApp.getIssue(issueKey);
  if (!issue) return false;
  if ((issue.fields.labels || []).includes('change-ripple-task')) return false;
  return factsFromEco({ summary: issue.fields.summary, descriptionAdf: issue.fields.description }).length > 0;
}
