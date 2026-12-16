/**
 * "Create revision tasks" action: the agent's way to do what the panel's
 * button does. One Jira task per page to update, assigned to the page owner
 * and linked to the change. Runs a fresh analysis first. Pages with only
 * needs-review findings get a task once someone includes them in the panel.
 */
import { createRevisionTasks } from '../review/service.js';
import { resolveIssueKey } from './analyze.js';
import { logError } from '../core/log.js';

export async function createRevisionTasksAction(payload) {
  const ecoKey = resolveIssueKey(payload);
  if (!ecoKey) return { status: 'need-input', message: 'Which engineering change? Give a Jira key such as ECO-1.' };
  try {
    const result = await createRevisionTasks(ecoKey, ecoKey.split('-')[0], { fresh: true });
    if (result.status !== 'ok') return result;
    return {
      ...result,
      ecoKey,
      note:
        (result.created.length ? `Created ${result.created.length} task(s), linked to ${ecoKey}.` : 'No new tasks were needed.') +
        (result.pendingReview
          ? ` ${result.pendingReview} needs-review finding(s) are undecided: include them in the Change Ripple panel on ${ecoKey} to get tasks for them.`
          : ''),
    };
  } catch (error) {
    logError('revision-tasks', error, { eco: ecoKey });
    return { status: 'error', message: `Could not create tasks for ${ecoKey}: ${error.message}` };
  }
}
