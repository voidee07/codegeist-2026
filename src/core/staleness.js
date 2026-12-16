/**
 * Evidence scoring: decide whether one unit of a document is made stale by a
 * change fact. Scores come from fixed weights so every decision can be
 * explained to a reviewer (see docs/DESIGN.md D13–D18).
 *
 *   entity:  exact tag in the unit        +0.40
 *            tag only in heading/title     +0.20
 *            group ("all Line 2 valves")   +0.15
 *   parameter name or synonym             +0.25
 *   old value (with unit)                 +0.30
 *   all three in the same unit            +0.05
 *
 * Buckets: stale ≥ 0.80 · review 0.50–0.79 · mention (exact tag only)
 * · up-to-date (new value present, old value absent) · none.
 */
import { TAG_PATTERN, parameterTerms } from './facts.js';
import { splitUnits } from './sections.js';
import { UNIT_SPELLINGS, findConverted, convertLike } from './units.js';

export const WEIGHTS = {
  entityExact: 0.4,
  entityHeading: 0.2,
  entityGroup: 0.15,
  parameter: 0.25,
  oldValue: 0.3,
  sameUnitBonus: 0.05,
};

export const THRESHOLDS = { stale: 0.8, review: 0.5 };

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Regex for a number that is not part of a tag or a larger number.
 * Decimals match with either separator ("2.5" or "2,5").
 */
function numberPattern(number) {
  const digits = escapeRegex(String(number)).replace('\\.', '[.,]');
  return `(?<![\\w.,\\-])${digits}(?![\\d]|[.,]\\d)`;
}

/**
 * Range or transition that starts or ends with the value: "12-14 Nm",
 * "12–14", "10 to 12 Nm", "from 55 °C to 60 °C". The other number must not
 * be part of a tag ("FL-208 to 12 Nm" is not a range).
 */
function inRange(text, value) {
  const num = numberPattern(value.number);
  const unit = '(?:\\s*(?:%|°\\s?[a-z]|[a-z]{1,4}))?';
  const sep = '\\s*(?:-|–|—|to)\\s*';
  const other = '(?<![\\w.,\\-])\\d+(?:[.,]\\d+)?';
  return new RegExp(`${num}${unit}${sep}\\d|${other}${unit}${sep}${num}`, 'i').test(text);
}

/**
 * A range that strictly contains the value: "10–14 Nm" contains 12 Nm.
 * The unit must follow the range or appear in the table header.
 */
function rangeContains(text, value, context = '') {
  if (!value || value.number == null) return false;
  const spellings = UNIT_SPELLINGS[value.unit] ?? (value.unit ? [value.unit] : []);
  const n = '(\\d+(?:[.,]\\d+)?)';
  // "10–14 Nm", "10 to 14 Nm", and "between 10 and 14 Nm" (unit may follow either bound).
  const dashed = new RegExp(`(?<![\\w.,\\-])${n}\\s*(?:-|–|—|to)\\s*${n}\\s*([^\\s\\d.,;)]*)`, 'gi');
  const between = new RegExp(`between\\s+${n}\\s*(?:[^\\s\\d]{1,6}\\s+)?and\\s+${n}\\s*([^\\s\\d.,;)]*)`, 'gi');
  for (const m of [...String(text).matchAll(dashed), ...String(text).matchAll(between)]) {
    const lo = Number(m[1].replace(',', '.'));
    const hi = Number(m[2].replace(',', '.'));
    if (!(lo < value.number && value.number < hi)) continue;
    const after = m[3].toLowerCase();
    const unitOk =
      spellings.length === 0 ||
      spellings.some((sp) => after.startsWith(sp)) ||
      spellings.some((sp) => new RegExp(`(?<![a-z])${escapeRegex(sp)}(?![a-z])`).test(context.toLowerCase()));
    if (unitOk) return true;
  }
  return false;
}

/**
 * Regex for the changed entity that tolerates case and spacing:
 * FL-208, fl-208, FL 208 and FL208 all match; FL-2080 and FL-208A don't.
 */
function entityPattern(entity, aliases = []) {
  const match = String(entity).match(/^([A-Za-z]+)[-\s]?(\d+[A-Za-z]?)$/);
  const body = match ? `${escapeRegex(match[1])}[-\\s]?${escapeRegex(match[2])}` : escapeRegex(entity);
  // Register aliases ("Flange 208"): any run of spaces or dashes between words.
  const alternates = aliases
    .filter(Boolean)
    .map((alias) => alias.trim().split(/[\s\-]+/).map(escapeRegex).join('[-\\s]+'));
  return new RegExp(`(?<![A-Za-z0-9])(?:${[body, ...alternates].join('|')})(?![A-Za-z0-9])`, 'i');
}

function convertedLabel(text, value) {
  const found = findConverted(text, value);
  return found ? `${found.raw} ${UNIT_SPELLINGS[found.unit][0]}` : null;
}

const sameTag = (a, b) => squashTag(a) === squashTag(b);
const squashTag = (tag) => String(tag).toUpperCase().replace(/[-\s]/g, '');

/**
 * Does `text` state `value`? "12 Nm", "12Nm" and "12 newton metres" all count.
 * A bare "12" counts only if the unit appears elsewhere in the unit or its
 * table header ("Torque (Nm)" column).
 */
export function mentionsValue(text, value, context = '') {
  if (!value) return false;
  const lower = text.toLowerCase();
  const spellings = UNIT_SPELLINGS[value.unit] ?? (value.unit ? [value.unit] : []);
  const num = numberPattern(value.number);
  if (spellings.length === 0) return new RegExp(num).test(lower);

  const withUnit = new RegExp(
    `${num}\\s*(?:${spellings.map(escapeRegex).join('|')})(?![a-z])`,
  );
  if (withUnit.test(lower)) return true;
  if (findConverted(text, value)) return true;

  const bare = new RegExp(num).test(lower);
  if (!bare) return Boolean(findConverted(text, value));
  const haystack = `${lower} ${context.toLowerCase()}`;
  return spellings.some((s) => new RegExp(`(?<![a-z])${escapeRegex(s)}(?![a-z])`).test(haystack));
}

function mentionsParameter(text, parameter) {
  const lower = text.toLowerCase();
  return parameterTerms(parameter).some((term) =>
    new RegExp(`(?<![a-z])${escapeRegex(term)}(?![a-z])`).test(lower),
  );
}

const squash = (value) => String(value || '').toLowerCase().replace(/[\s\-_]+/g, '');

/** Group match ignores spacing so "Line 2", "Line-2" and "Line2" all match. */
function mentionsGroup(text, groups) {
  const haystack = squash(text);
  return (groups || []).some((group) => group && haystack.includes(squash(group)));
}

/**
 * Score one unit against one fact.
 * @param {object} unit   from splitUnits()
 * @param {object} fact   from facts.js
 * @param {object} page   { title }
 */
export function scoreUnit(unit, fact, page = {}) {
  const headerText = (unit.headerCells || []).join(' ');
  const entityRe = entityPattern(fact.entity, fact.aliases);
  const exact = entityRe.test(unit.text);
  const others = (unit.text.match(TAG_PATTERN) || []).filter(
    (tag) => !sameTag(tag, fact.entity) && !isDocumentId(tag),
  );
  const otherEquipment = !exact && others.length > 0;
  const headingContext = `${page.title || ''} ${unit.heading || ''}`;
  const inHeading = !exact && entityRe.test(headingContext);
  const inGroup =
    !exact && !inHeading && !otherEquipment &&
    (mentionsGroup(unit.text, fact.groups) || mentionsGroup(headingContext, fact.groups));

  const within = rangeContains(unit.text, fact.from, headerText);
  const oldValue = mentionsValue(unit.text, fact.from, headerText) || within;
  const evidence = {
    entity: exact ? 'exact' : inHeading ? 'heading' : inGroup ? 'group' : null,
    parameter: mentionsParameter(`${unit.text} ${headerText}`, fact.parameter),
    oldValue,
    newValue: mentionsValue(unit.text, fact.to, headerText),
    range: within || (oldValue && inRange(unit.text, fact.from)),
    viaAlias: exact && !entityPattern(fact.entity).test(unit.text),
    converted: oldValue && !new RegExp(numberPattern(fact.from.number)).test(unit.text.toLowerCase())
      ? convertedLabel(unit.text, fact.from)
      : null,
    otherEquipment: otherEquipment ? others : [],
    changeRecord: false,
  };
  // "torque changed from 12 Nm to 14 Nm": a record of this change, not a stale value.
  evidence.changeRecord =
    evidence.oldValue &&
    evidence.newValue &&
    new RegExp(
      `\\b(?:changed|increased|decreased|raised|lowered|updated|revised|reduced)\\b[^.;]{0,30}?\\bfrom\\s+${numberPattern(fact.from.number)}[^.;]{0,15}?\\bto\\s+${numberPattern(fact.to.number)}`,
      'i',
    ).test(unit.text);

  let score = 0;
  if (evidence.entity === 'exact') score += WEIGHTS.entityExact;
  if (evidence.entity === 'heading') score += WEIGHTS.entityHeading;
  if (evidence.entity === 'group') score += WEIGHTS.entityGroup;
  if (evidence.parameter) score += WEIGHTS.parameter;
  if (evidence.oldValue) score += WEIGHTS.oldValue;
  if (evidence.entity === 'exact' && evidence.parameter && evidence.oldValue) {
    score += WEIGHTS.sameUnitBonus;
  }
  score = Math.round(score * 100) / 100;

  return { score, bucket: bucketFor(score, evidence), evidence };
}

/**
 * Tags that name documents rather than equipment (SOP-017, WI-12, ECO-3)
 * must not count as "other equipment".
 */
function isDocumentId(tag) {
  return /^(SOP|WI|ECO|ECN|PM|DOC|REV|QA|CAPA)-/i.test(tag);
}

function bucketFor(score, evidence) {
  if (!evidence.entity) return 'none';
  if (evidence.newValue && !evidence.oldValue && evidence.parameter) return 'up-to-date';
  if (evidence.changeRecord) return 'up-to-date';
  // Old value only as a range bound, or old and new side by side ("was 12,
  // now 14"): a person has to read it.
  if ((evidence.range || evidence.newValue) && score >= THRESHOLDS.review) return 'review';
  if (score >= THRESHOLDS.stale) return 'stale';
  if (score >= THRESHOLDS.review && evidence.oldValue) return 'review';
  if (evidence.entity === 'exact') return 'mention';
  return 'none';
}

/**
 * Suggested rewrite: replace the old number with the new one, keeping the
 * surrounding wording and unit spelling. Returns null if the old value is
 * not found verbatim.
 */
export function suggestRewrite(text, fact) {
  const pattern = new RegExp(numberPattern(fact.from.number));
  if (pattern.test(text)) return text.replace(pattern, String(fact.to.number));
  // Old value written in another unit: rewrite it in that unit.
  const found = findConverted(text, fact.from);
  const replacement = found && convertLike(fact.to, found);
  if (!replacement) return null;
  return text.replace(new RegExp(`(?<![\\w.,\\-])${escapeRegex(found.raw)}(?![\\d]|[.,]\\d)`), replacement);
}

/**
 * Analyse one page against every fact of a change.
 * @param {{id: string, title: string, adf: object}} page
 * @param {Array} facts
 * @returns {{pageId, title, findings: Array, siblings: Array}}
 */
export function analyzePage(page, facts) {
  const units = splitUnits(page.adf);
  const findings = [];
  const siblings = [];
  // Equipment already in the change is never "related equipment".
  const inChange = new Set(facts.map((f) => squashTag(f.entity)));

  for (const fact of facts) {
    for (const unit of units) {
      const result = scoreUnit(unit, fact, page);

      // Same parameter and old value on *other* equipment: a candidate for
      // "did you also mean to change these?" — never flagged as stale.
      // The unit's subject is its first tag (a table row's first cell, a
      // step's first tag); tools and gauges named later in the line are not.
      if (result.evidence.otherEquipment.length && result.evidence.parameter && result.evidence.oldValue) {
        const subject = result.evidence.otherEquipment[0];
        if (!inChange.has(squashTag(subject)) && !siblings.some((s) => s.tag === subject && s.entity === fact.entity && s.parameter === fact.parameter)) {
          siblings.push({ tag: subject, entity: fact.entity, parameter: fact.parameter, unitLabel: unit.label, text: unit.text });
        }
      }
      if (result.bucket === 'none') continue;

      findings.push({
        unitId: unit.id,
        label: unit.label,
        kind: unit.kind,
        text: unit.text,
        entity: fact.entity,
        parameter: fact.parameter,
        from: fact.from.raw,
        to: fact.to.raw,
        bucket: result.bucket,
        score: result.score,
        evidence: result.evidence,
        suggestion:
          result.bucket === 'stale' || result.bucket === 'review' ? suggestRewrite(unit.text, fact) : null,
      });
    }
  }

  const order = { stale: 0, review: 1, 'up-to-date': 2, mention: 3 };
  findings.sort((a, b) => order[a.bucket] - order[b.bucket] || b.score - a.score);
  return { pageId: page.id, title: page.title, findings, siblings };
}

/** Overall status of a page: its worst finding. */
export function pageStatus(findings) {
  if (findings.some((f) => f.bucket === 'stale')) return 'stale';
  if (findings.some((f) => f.bucket === 'review')) return 'review';
  if (findings.some((f) => f.bucket === 'up-to-date')) return 'up-to-date';
  return 'mention';
}
