/**
 * Targeted candidate search: CQL queries that find the pages that could
 * state a changed value, instead of reading every page in a space.
 *
 * Per fact:
 *   tag    text ~ "FL-208" OR text ~ "FL208"   (spaced/hyphenated forms are one phrase to the index)
 *   group  text ~ "Line 2" AND text ~ "12" AND (text ~ "torque" OR …)
 *          for "all Line 2 flanges…" pages that never name the tag
 *
 * Pages that only name the tag in their title or heading are found by the
 * tag query too (the index covers titles).
 */
import { parameterTerms } from './facts.js';

/** Strip characters that would break out of a CQL string. */
const cqlText = (value) => String(value).replace(/["\\]/g, ' ').trim();

export function candidateQueries(facts, { spaceKeys = [] } = {}) {
  const queries = new Set();
  const inSpaces = spaceKeys.length ? ` AND space in (${spaceKeys.map((k) => `"${cqlText(k)}"`).join(',')})` : '';

  for (const fact of facts) {
    const tag = cqlText(fact.entity);
    const squashed = tag.replace(/[-\s]/g, '');
    const tagClause = squashed !== tag ? `(text ~ "\\"${tag}\\"" OR text ~ "${squashed}")` : `text ~ "\\"${tag}\\""`;
    queries.add(`type = page AND ${tagClause}`);

    // Group pages are only searched inside the plant spaces: "Line 2" alone
    // is too common across a whole site.
    for (const group of fact.groups || []) {
      const terms = parameterTerms(fact.parameter).map((t) => `text ~ "${cqlText(t)}"`);
      queries.add(
        `type = page AND text ~ "\\"${cqlText(group)}\\"" AND text ~ "${fact.from.number}"` +
          ` AND (${terms.join(' OR ')})${inSpaces}`,
      );
    }
  }
  return [...queries];
}

/** One query per register alias ("Flange 208"); site-wide unless spaceKeys are given. */
export function aliasQueries(facts, { spaceKeys = [] } = {}) {
  const inSpaces = spaceKeys.length ? ` AND space in (${spaceKeys.map((k) => `"${cqlText(k)}"`).join(',')})` : '';
  const queries = new Set();
  for (const fact of facts) {
    for (const alias of fact.aliases || []) queries.add(`type = page AND text ~ "\\"${cqlText(alias)}\\""${inSpaces}`);
  }
  return [...queries];
}
