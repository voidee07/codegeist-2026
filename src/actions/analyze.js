/**
 * "Analyze change impact" action.
 *
 * Given an ECO key, finds every Confluence page that states the changed
 * value for the changed equipment and reports which sections are stale.
 *
 * Candidate pages come from targeted Confluence searches (see
 * core/candidates.js): one per changed tag, one per "Line 2"-style group.
 * Small plant spaces (≤ SMALL_SPACE pages) are also listed in full, because
 * the search index lags a minute or so behind freshly created pages.
 */
import { confluence, jira } from '../atlassian/client.js';
import { factsFromEco } from '../core/facts.js';
import { candidateQueries, aliasQueries } from '../core/candidates.js';
import { aliasesFromAdf, mergeAliasMaps, applyAliases } from '../core/aliases.js';
import { analyzePage, pageStatus } from '../core/staleness.js';
import { llmEnabled, runLlmCheck } from '../atlassian/llm.js';
import { DEMO_SPACE_KEYS } from '../seed/profiles.js';
import { logLine, logError, since } from '../core/log.js';

const ISSUE_KEY = /^[A-Z][A-Z0-9]+-\d+$/;
const MAX_PAGES = 40;
const SMALL_SPACE = 50;

/** Pick the ECO key from the inputs, falling back to the issue being viewed. */
export function resolveIssueKey(payload) {
  const fromInput = String(payload?.ecoKey || '').trim().toUpperCase();
  if (ISSUE_KEY.test(fromInput)) return fromInput;
  const fromContext = payload?.context?.jira?.issueKey;
  return typeof fromContext === 'string' && ISSUE_KEY.test(fromContext) ? fromContext : null;
}

export async function analyzeChange(ecoKey) {
  const issue = await jira.getIssue(ecoKey);
  if (!issue) return { status: 'not-found', message: `No Jira work item ${ecoKey} is visible to you.` };

  const facts = factsFromEco({
    summary: issue.fields.summary,
    descriptionAdf: issue.fields.description,
  });
  if (facts.length === 0) {
    return {
      status: 'no-change-table',
      message:
        `${ecoKey} has no change table. Add a table to the description with columns ` +
        'Item | Parameter | From | To (and optionally Line).',
    };
  }

  // Candidate pages: targeted searches, plus small plant spaces in full.
  const ids = new Set();
  const queries = candidateQueries(facts, { spaceKeys: DEMO_SPACE_KEYS });
  const found = await Promise.all(queries.map((cql) => confluence.searchPageIds(cql).catch(() => [])));
  for (const list of found) for (const id of list) ids.add(id);
  const searched = ids.size;
  for (const spaceKey of DEMO_SPACE_KEYS) {
    const space = await confluence.getSpace(spaceKey);
    if (!space) continue;
    const pages = await confluence.listPages(space.id);
    if (pages.length <= SMALL_SPACE) for (const page of pages) ids.add(page.id);
  }

  // Fetch pages in small parallel batches: the panel resolver has a 25 s limit.
  const fetched = await fetchPages([...ids].slice(0, MAX_PAGES));

  // Aliases from any equipment register among the candidates ("Flange 208"
  // for FL-208), then search once more for pages that only use an alias.
  const factsWithAliases = applyAliases(facts, mergeAliasMaps(...fetched.map((p) => aliasesFromAdf(p.adf))));
  const aliasCql = aliasQueries(factsWithAliases);
  if (aliasCql.length) {
    const before = ids.size;
    const more = await Promise.all(aliasCql.map((cql) => confluence.searchPageIds(cql).catch(() => [])));
    for (const list of more) for (const id of list) ids.add(id);
    const extra = [...ids].slice(before).slice(0, Math.max(0, MAX_PAGES - fetched.length));
    fetched.push(...(await fetchPages(extra)));
  }

  const pages = [];
  for (const page of fetched) {
    const result = analyzePage(page, factsWithAliases);
    if (result.findings.length === 0 && result.siblings.length === 0) continue;
    pages.push({ ...result, webui: page.webui, url: page.url, ownerId: page.ownerId });
  }

  // Optional AI second opinion on review findings (flag off by default).
  let ai = null;
  if (llmEnabled()) {
    const result = await runLlmCheck(pages);
    pages.splice(0, pages.length, ...result.pages);
    ai = { checked: result.checked, tokens: result.tokens };
  }

  const order = { stale: 0, review: 1, 'up-to-date': 2, mention: 3 };
  pages.sort((a, b) => order[pageStatus(a.findings)] - order[pageStatus(b.findings)]);

  return {
    ecoKey,
    summary: issue.fields.summary,
    facts: factsWithAliases,
    pagesScanned: fetched.length,
    ai,
    candidates: { queries: queries.length + aliasCql.length, fromSearch: searched, total: ids.size, truncated: ids.size > MAX_PAGES },
    pages,
  };
}

async function fetchPages(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 8) {
    const batch = await Promise.all(ids.slice(i, i + 8).map((id) => confluence.getPage(id)));
    out.push(...batch.filter(Boolean));
  }
  return out;
}

/** Rovo action handler: compact, readable result for the agent. */
export async function analyzeChangeImpact(payload) {
  const ecoKey = resolveIssueKey(payload);
  if (!ecoKey) {
    return { status: 'need-input', message: 'Which engineering change? Give a Jira key such as ECO-1.' };
  }
  const start = Date.now();
  let result;
  try {
    result = await analyzeChange(ecoKey);
  } catch (error) {
    logError('analyze', error, { eco: ecoKey });
    return { status: 'error', message: `Could not analyse ${ecoKey}: ${error.message}` };
  }
  if (!result.pages) {
    logLine('analyze', { eco: ecoKey, status: result.status, ms: since(start) });
    return result;
  }

  const withFindings = result.pages.filter((p) => p.findings.length);
  const stale = withFindings.filter((p) => pageStatus(p.findings) === 'stale');
  const review = withFindings.filter((p) => pageStatus(p.findings) === 'review');
  const siblings = dedupeSiblings(result.pages.flatMap((p) => p.siblings.map((s) => ({ ...s, page: p.title }))));

  logLine('analyze', {
    eco: ecoKey,
    facts: result.facts.length,
    queries: result.candidates.queries,
    searched: result.candidates.fromSearch,
    candidates: result.candidates.total,
    scanned: result.pagesScanned,
    truncated: result.candidates.truncated || undefined,
    aiChecked: result.ai?.checked,
    aiTokens: result.ai?.tokens,
    stale: stale.length,
    review: review.length,
    other: withFindings.length - stale.length - review.length,
    related: siblings.map((s) => s.tag),
    ms: since(start),
  });

  return {
    ecoKey: result.ecoKey,
    change: result.facts.map((f) => `${f.entity} ${f.parameter}: ${f.from.raw} → ${f.to.raw}`),
    pagesScanned: result.pagesScanned,
    ...(result.candidates.truncated
      ? { warning: `Only the first ${result.pagesScanned} of ${result.candidates.total} candidate pages were checked.` }
      : {}),
    summary: `${stale.length} stale, ${review.length} need review, ${withFindings.length - stale.length - review.length} mention only or up to date`,
    documents: withFindings.map((p) => ({
      page: p.title,
      status: pageStatus(p.findings),
      link: p.url ?? p.webui,
      sections: p.findings
        .filter((f) => f.bucket !== 'mention')
        .map((f) => ({
          where: f.label,
          status: f.bucket,
          currentText: f.text,
          suggestedText: f.suggestion,
          evidence: evidenceChips(f),
          ...(f.aiCheck ? { aiCheck: f.aiCheck } : {}),
        })),
    })),
    relatedEquipment: siblings,
  };
}

/** Human-readable evidence, e.g. ["FL-208 named", "torque", "12 Nm"]. */
export function evidenceChips(finding) {
  const chips = [];
  if (finding.evidence.entity === 'exact') {
    chips.push(finding.evidence.viaAlias ? `${finding.entity} by register alias` : `${finding.entity} named`);
  }
  if (finding.evidence.entity === 'heading') chips.push(`${finding.entity} in heading`);
  if (finding.evidence.entity === 'group') chips.push('group mention (e.g. "all Line 2")');
  if (finding.evidence.parameter) chips.push(finding.parameter);
  if (finding.evidence.oldValue) {
    chips.push(finding.evidence.converted ? `old value ${finding.from} as ${finding.evidence.converted}` : `old value ${finding.from}`);
  }
  if (finding.evidence.range) chips.push('old value is a range bound');
  if (finding.evidence.newValue) chips.push(`new value ${finding.to}`);
  return chips;
}

export function dedupeSiblings(siblings) {
  const seen = new Map();
  for (const s of siblings) {
    const key = `${s.tag}|${s.entity}`;
    if (!seen.has(key)) {
      seen.set(key, {
        tag: s.tag,
        sharesOldValueWith: s.entity,
        parameter: s.parameter,
        seenIn: s.page,
        text: s.text,
      });
    }
  }
  return [...seen.values()];
}
