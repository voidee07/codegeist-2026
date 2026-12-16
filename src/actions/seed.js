/**
 * "Load demo plant" action.
 *
 * Creates, if they don't exist yet, one or both demo profiles:
 *   - assembly: Confluence space PLANT with Line 2 SOPs
 *   - pharma:   Confluence space PHARMA with tablet-plant SOPs
 * plus the shared Jira project ECO with each profile's engineering changes.
 *
 * Safe to run again: everything is looked up first and only missing items
 * are created. Runs as the calling user, who must be allowed to create
 * spaces and projects (a site admin on a judge's test site is).
 */
import { confluence, jira } from '../atlassian/client.js';
import { ECO_PROJECT, ecoDescription } from '../seed/plant.js';
import { PROFILES, resolveProfiles } from '../seed/profiles.js';
import { logLine, logError, since } from '../core/log.js';
import { adfText } from '../core/adf.js';

const DEMO_LABEL = 'change-ripple-demo';

export async function loadDemoPlant(payload, context) {
  const start = Date.now();
  const profileKeys = resolveProfiles(payload?.profile);
  const refresh = payload?.refresh === true || String(payload?.refresh).toLowerCase() === 'true';
  try {
    const result = await seed(profileKeys, context?.principal?.accountId, refresh);
    logLine('load-demo-plant', {
      profiles: profileKeys,
      created: result.created.length,
      refreshed: result.refreshed.length,
      existing: result.alreadyPresent.length,
      ecos: result.ecoKeys,
      ms: since(start),
    });
    return result;
  } catch (error) {
    logError('load-demo-plant', error, { profiles: profileKeys });
    return { status: 'error', message: `Could not load the demo data: ${error.message}` };
  }
}

async function seed(profileKeys, accountId, refresh) {
  const created = [];
  const refreshed = [];
  const alreadyPresent = [];
  const ecoKeys = [];

  // Jira project first: if the user can't create projects, fail before
  // creating any Confluence content.
  const project = await jira.getProject(ECO_PROJECT.key);
  if (!project) {
    if (!accountId) throw new Error('Cannot create the ECO project without a user context.');
    await jira.createProject({
      key: ECO_PROJECT.key,
      name: ECO_PROJECT.name,
      description: 'Engineering change orders for the plant (Change Ripple demo).',
      leadAccountId: accountId,
    });
    created.push(`Jira project ${ECO_PROJECT.name} (${ECO_PROJECT.key})`);
  } else {
    alreadyPresent.push(`Jira project ${ECO_PROJECT.key}`);
  }

  for (const key of profileKeys) {
    const profile = PROFILES[key];

    let space = await confluence.getSpace(profile.space.key);
    if (!space) {
      space = await confluence.createSpace(profile.space.key, profile.space.name, `Change Ripple demo: ${profile.label}.`);
      created.push(`Confluence space ${profile.space.name} (${profile.space.key})`);
    } else {
      alreadyPresent.push(`Confluence space ${profile.space.key}`);
    }

    for (const page of profile.pages) {
      const existing = await confluence.findPage(space.id, page.title);
      if (existing) {
        // Refresh: bring an existing demo page up to the latest seed content.
        // Compared as text, so unchanged pages get no new version.
        const current = refresh ? await confluence.getPage(existing.id) : null;
        if (current && adfText(current.adf).trim() !== adfText(page.adf).trim()) {
          await confluence.updatePage(current.id, page.title, page.adf, current.version, 'Change Ripple demo refresh');
          refreshed.push(page.title);
        } else {
          alreadyPresent.push(page.title);
        }
        continue;
      }
      await confluence.createPage(space.id, page.title, page.adf);
      created.push(`Page: ${page.title}`);
    }

    for (const eco of profile.ecos) {
      const label = `${DEMO_LABEL}-${eco.slug}`;
      const [found] = await jira.search(`project = ${ECO_PROJECT.key} AND labels = "${label}"`);
      if (found) {
        alreadyPresent.push(`${found.key} ${eco.summary}`);
        ecoKeys.push(found.key);
        continue;
      }
      const issue = await jira.createIssue({
        projectKey: ECO_PROJECT.key,
        summary: eco.summary,
        descriptionAdf: ecoDescription(eco),
        labels: [DEMO_LABEL, label, `eco-${eco.status.toLowerCase()}`, `profile-${key}`],
      });
      created.push(`${issue.key} ${eco.summary}`);
      ecoKeys.push(issue.key);
    }
  }

  return {
    status: 'ok',
    profiles: profileKeys.map((key) => PROFILES[key].label),
    created,
    refreshed,
    alreadyPresent,
    ecoKeys,
    nextStep: ecoKeys.length ? `Ask: "What does ${ecoKeys[0]} make stale?"` : undefined,
    note:
      'New pages can take up to a minute to appear in Confluence search.' +
      (refresh ? ' Refresh updates demo pages only; engineering changes are left as they are.' : ''),
  };
}
