/**
 * avi:jira:updated:issue trigger: when the change table (description) or
 * summary of a change is edited, the cached analysis is dropped and the
 * release gate holds until someone re-analyses.
 */
import { kvs } from '@forge/kvs';
import { markOutdated } from '../review/service.js';
import { logLine } from '../core/log.js';

const WATCHED = new Set(['description', 'summary']);

export async function onIssueUpdated(event) {
  const issueKey = event?.issue?.key;
  const fields = (event?.changelog?.items || []).map((item) => String(item.field || item.fieldId || '').toLowerCase());
  if (!issueKey || !fields.some((f) => WATCHED.has(f))) return;
  // Only changes Change Ripple has seen before.
  if (!(await kvs.get(`readiness:${issueKey}`))) return;
  await markOutdated(issueKey);
  logLine('change-edited', { eco: issueKey, fields });
}
