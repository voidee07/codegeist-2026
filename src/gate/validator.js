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
import { gateDecision } from '../core/gate.js';
import { logLine, logError } from '../core/log.js';

export async function validateRelease({ issue }) {
  const issueKey = issue?.key;
  try {
    const snapshot = await kvs.get(`readiness:${issueKey}`);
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
