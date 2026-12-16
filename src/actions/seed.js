/**
 * "Load demo plant" action.
 *
 * Creates, if they don't exist yet:
 *   - Confluence space PLANT ("Plant SOPs") with the demo SOP pages
 *   - Jira project ECO ("Engineering Changes") with two demo changes
 *
 * Safe to run again: everything is looked up first and only missing items
 * are created. Runs as the calling user, who must be allowed to create
 * spaces and projects (a site admin on a judge's test site is).
 */
import { confluence, jira } from '../atlassian/client.js';
import { PLANT_SPACE, ECO_PROJECT, PAGES, ECOS, ecoDescription } from '../seed/plant.js';

const DEMO_LABEL = 'change-ripple-demo';

export async function loadDemoPlant(payload, context) {
  const accountId = context?.principal?.accountId;
  const created = [];
  const existing = [];

  // --- Confluence: space and SOP pages
  let space = await confluence.getSpace(PLANT_SPACE.key);
  if (!space) {
    space = await confluence.createSpace(
      PLANT_SPACE.key,
      PLANT_SPACE.name,
      'Standard operating procedures and work instructions for Line 2 (Change Ripple demo).',
    );
    created.push(`Confluence space ${PLANT_SPACE.name} (${PLANT_SPACE.key})`);
  } else {
    existing.push(`Confluence space ${PLANT_SPACE.key}`);
  }

  for (const page of PAGES) {
    const found = await confluence.findPage(space.id, page.title);
    if (found) {
      existing.push(page.title);
      continue;
    }
    await confluence.createPage(space.id, page.title, page.adf);
    created.push(`Page: ${page.title}`);
  }

  // --- Jira: project and engineering changes
  let project = await jira.getProject(ECO_PROJECT.key);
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
    existing.push(`Jira project ${ECO_PROJECT.key}`);
  }

  const ecoKeys = [];
  for (const eco of ECOS) {
    const label = `${DEMO_LABEL}-${eco.slug}`;
    const [found] = await jira.search(`project = ${ECO_PROJECT.key} AND labels = "${label}"`);
    if (found) {
      existing.push(`${found.key} ${eco.summary}`);
      ecoKeys.push(found.key);
      continue;
    }
    const issue = await jira.createIssue({
      projectKey: ECO_PROJECT.key,
      summary: eco.summary,
      descriptionAdf: ecoDescription(eco),
      labels: [DEMO_LABEL, label, `eco-${eco.status.toLowerCase()}`],
    });
    created.push(`${issue.key} ${eco.summary}`);
    ecoKeys.push(issue.key);
  }

  return {
    status: 'ok',
    created,
    alreadyPresent: existing,
    nextStep: `Ask: "What does ${ecoKeys[0]} make stale?"`,
    note: 'New pages can take up to a minute to appear in Confluence search.',
  };
}
