/**
 * "Analyze change impact" Rovo action: compact, readable result for the
 * agent. Uses the shared review service so the panel and the release gate
 * see the same analysis.
 */
import { pageStatus } from '../core/staleness.js';
import { logLine, logError, since } from '../core/log.js';
import { resolveIssueKey, evidenceChips, dedupeSiblings } from './analyze.js';
import { loadAnalysis } from '../review/service.js';

/** Rovo action handler: compact, readable result for the agent. */
export async function analyzeChangeImpact(payload) {
  const ecoKey = resolveIssueKey(payload);
  if (!ecoKey) {
    return { status: 'need-input', message: 'Which engineering change? Give a Jira key such as ECO-1.' };
  }
  const start = Date.now();
  let result;
  try {
    // Fresh analysis, cached for the panel and the release gate.
    result = await loadAnalysis(ecoKey, true);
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

