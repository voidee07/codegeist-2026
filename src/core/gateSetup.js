/**
 * One-click setup of the release gate: decide which workflow transitions
 * release a change, and add the Change Ripple validator to them.
 *
 * Pure functions; the Jira calls live in src/home/gateSetup.js.
 */

export const GATE_MODULE_KEY = 'change-ripple-release-gate';
const VALIDATOR_RULE = 'forge:expression-validator';
// Transitions into a "done" status that are not a release.
const NOT_A_RELEASE = /reject|cancel|won.?t|abandon|declin|withdraw|duplicate|obsolete/i;

/**
 * Extension key of the gate validator, from the calling module's localId
 * ("ari:cloud:ecosystem::extension/<appId>/<envId>/static/<module>").
 */
export function gateExtensionKey(localId = '') {
  const match = /^(ari:cloud:ecosystem::extension\/[^/]+\/[^/]+)\/static\//.exec(localId);
  if (!match) throw new Error('Cannot tell which app environment is running.');
  return `${match[1]}/static/${GATE_MODULE_KEY}`;
}

/** Transitions that move a change into a done-category status that means "released". */
export function releaseTransitions(workflow, statuses) {
  const byRef = new Map(statuses.map((s) => [s.statusReference ?? s.id, s]));
  return (workflow.transitions || []).filter((t) => {
    const to = byRef.get(t.toStatusReference);
    return to && to.statusCategory === 'DONE' && !NOT_A_RELEASE.test(to.name) && !NOT_A_RELEASE.test(t.name || '');
  });
}

export const hasGate = (transition, key) => (transition.validators || []).some((v) => v.parameters?.key === key);

/** Adds the gate to each release transition. Returns the names it added it to. */
export function addGate(workflow, statuses, key) {
  const added = [];
  for (const t of releaseTransitions(workflow, statuses)) {
    if (hasGate(t, key)) continue;
    t.validators = [...(t.validators || []), { ruleKey: VALIDATOR_RULE, parameters: { key, config: '{}', disabled: 'false' } }];
    added.push(t.name);
  }
  return added;
}
