/**
 * "Add equipment to change" action.
 *
 * When the engineer confirms that related equipment (e.g. FL-305, which
 * shares the old torque) should change too, add it to the ECO's change
 * table by copying the related row. Rovo shows a confirmation first
 * (actionVerb UPDATE). The cached analysis is cleared so the panel and the
 * next question re-analyse with the wider scope.
 */
import { kvs } from '@forge/kvs';
import { jira } from '../atlassian/client.js';
import { addEquipmentRows } from '../core/ecoTable.js';
import { resolveIssueKey } from './analyze.js';
import { logLine, logError, since } from '../core/log.js';

export async function addEquipmentToChange(payload) {
  const start = Date.now();
  const ecoKey = resolveIssueKey(payload);
  const tags = String(payload?.equipment || '')
    .split(/[,;]|\band\b/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (!ecoKey) return { status: 'need-input', message: 'Which engineering change? Give a Jira key such as ECO-1.' };
  if (!tags.length) return { status: 'need-input', message: 'Which equipment should be added, for example FL-305?' };

  try {
    const issue = await jira.getIssue(ecoKey);
    if (!issue) return { status: 'not-found', message: `No Jira work item ${ecoKey} is visible to you.` };

    const result = addEquipmentRows(issue.fields.description, {
      tags,
      entity: payload?.sameAs ? String(payload.sameAs).trim().toUpperCase() : null,
      parameter: payload?.parameter || null,
    });
    if (result.error) return { status: 'error', message: result.error };
    if (result.added.length) {
      await jira.updateDescription(ecoKey, result.adf);
      await kvs.delete(`analysis:${ecoKey}`);
    }
    logLine('add-equipment', { eco: ecoKey, added: result.added, already: result.already, invalid: result.invalid, ms: since(start) });
    return {
      status: 'ok',
      ecoKey,
      added: result.added,
      alreadyInChange: result.already,
      notRecognised: result.invalid,
      nextStep: result.added.length ? `Run the analysis for ${ecoKey} again to include the new equipment.` : undefined,
    };
  } catch (error) {
    logError('add-equipment', error, { eco: ecoKey });
    return { status: 'error', message: `Could not update ${ecoKey}: ${error.message}` };
  }
}
