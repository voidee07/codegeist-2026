/**
 * Adds the Change Ripple release gate to the workflow(s) of the ECO project,
 * as the Jira admin who clicked the button (needs manage:jira-configuration).
 */
import api, { route } from '@forge/api';
import { ECO_PROJECT } from '../seed/plant.js';
import { addGate, hasGate, releaseTransitions, gateExtensionKey } from '../core/gateSetup.js';
import { logLine } from '../core/log.js';

async function jiraCall(method, path, body) {
  const response = await api.asUser().requestJira(path, {
    method,
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  if (!response.ok) {
    const err = new Error(`Jira ${method} failed (${response.status}): ${text.slice(0, 200)}`);
    err.status = response.status;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}

/** The ECO project's workflows with their transitions, or a reason it can't be done. */
async function loadWorkflows() {
  const project = await jiraCall('GET', route`/rest/api/3/project/${ECO_PROJECT.key}`).catch((e) => {
    if (e.status === 404) return null;
    throw e;
  });
  if (!project) return { reason: 'Load a demo plant first: there is no ECO project yet.' };
  if (project.simplified) return { reason: 'The ECO project is team-managed: add the validator in its workflow editor.' };

  const schemes = await jiraCall('GET', route`/rest/api/3/workflowscheme/project?projectId=${project.id}`);
  const scheme = schemes?.values?.[0]?.workflowScheme;
  const names = [...new Set([scheme?.defaultWorkflow, ...Object.values(scheme?.issueTypeMappings || {})].filter(Boolean))];
  if (!names.length) return { reason: 'Could not find the ECO project workflow.' };

  const read = await jiraCall('POST', route`/rest/api/3/workflows?expand=values.transitions`, { workflowNames: names });
  return { workflows: read.workflows || [], statuses: read.statuses || [] };
}

/** Is the gate on every release transition? */
export async function gateStatus(localId) {
  try {
    const key = gateExtensionKey(localId);
    const { workflows, statuses, reason } = await loadWorkflows();
    if (reason) return { installed: false, reason };
    const transitions = workflows.flatMap((w) => releaseTransitions(w, statuses));
    return { installed: transitions.length > 0 && transitions.every((t) => hasGate(t, key)), transitions: transitions.map((t) => t.name) };
  } catch (e) {
    return { installed: false, reason: e.status === 403 ? 'Only a Jira admin can see or change workflows.' : null };
  }
}

/** Adds the validator; safe to run again. */
export async function setupGate(localId) {
  const key = gateExtensionKey(localId);
  const { workflows, statuses, reason } = await loadWorkflows();
  if (reason) return { ok: false, message: reason };

  const changed = [];
  for (const workflow of workflows) {
    const added = addGate(workflow, statuses, key);
    if (!added.length) continue;
    await jiraCall('POST', route`/rest/api/3/workflows/update`, {
      statuses: statuses.map(({ id, name, statusCategory, statusReference, description }) => ({ id, name, statusCategory, statusReference, description })),
      workflows: [
        {
          id: workflow.id,
          version: workflow.version,
          description: workflow.description,
          startPointLayout: workflow.startPointLayout,
          statuses: workflow.statuses,
          transitions: workflow.transitions,
        },
      ],
    });
    changed.push(...added.map((t) => `${workflow.name}: ${t}`));
  }
  logLine('gate-setup', { added: changed.length ? changed.join(', ') : '-' });
  const all = workflows.flatMap((w) => releaseTransitions(w, statuses).map((t) => t.name));
  if (!all.length) return { ok: false, message: 'No transition into a Done status was found in the ECO workflow.' };
  return {
    ok: true,
    message: changed.length
      ? `Release gate added to: ${[...new Set(all)].join(', ')}. ECO changes can now only be released once every affected page is updated.`
      : `The release gate is already on: ${[...new Set(all)].join(', ')}.`,
  };
}
