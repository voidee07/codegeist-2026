/**
 * jira:workflowValidator: blocks the transition it is added to (for
 * example "Implemented") while the change has undecided findings, pages
 * without revision tasks, or open revision tasks.
 *
 * Runs without a user session: reads the readiness snapshot from storage
 * and task statuses as the app. It never reads document content.
 */
import { kvs } from '@forge/kvs';
import { jiraAsApp } from '../atlassian/client.js';
import { factsFromEco } from '../core/facts.js';
import { gateDecision } from '../core/gate.js';
import { logLine, logError } from '../core/log.js';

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
    logLine('release-gate', { eco: issueKey, allowed: decision.result });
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
