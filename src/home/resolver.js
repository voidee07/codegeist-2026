/**
 * Change Ripple home page in Jira (Apps menu): load or refresh a demo plant
 * without Rovo, and see recent changes. Judges' sites may not have Rovo.
 */
import { makeResolver } from '@forge/resolver';
import { loadDemoPlant } from '../actions/seed.js';
import { jira } from '../atlassian/client.js';
import { PROFILES } from '../seed/profiles.js';

export const homeHandler = makeResolver({
  getHome: async () => {
    const issues = await jira
      .search('project = ECO AND labels = "change-ripple-demo" ORDER BY created ASC', ['summary', 'status', 'labels'])
      .catch(() => []);
    return {
      profiles: Object.entries(PROFILES).map(([value, p]) => ({ value, label: p.label })),
      changes: issues.map((i) => ({ key: i.key, summary: i.fields.summary, status: i.fields.status?.name })),
    };
  },
  loadDemo: async ({ payload, context }) =>
    loadDemoPlant(
      { profile: payload?.profile, refresh: Boolean(payload?.refresh) },
      { principal: { accountId: context?.accountId } },
    ),
});
