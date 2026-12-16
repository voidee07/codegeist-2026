/**
 * Change facts: what an engineering change (ECO) actually changes.
 *
 * A fact looks like:
 *   {
 *     entity: 'FL-208',            // equipment / part tag the change applies to
 *     parameter: 'torque',         // canonical parameter name
 *     from: { number: 12, unit: 'nm', raw: '12 Nm' },
 *     to:   { number: 14, unit: 'nm', raw: '14 Nm' },
 *     groups: ['Line 2'],          // optional: line/system the entity belongs to
 *   }
 *
 * The preferred source is a small table in the ECO description:
 *   | Item | Parameter | From | To | Line |
 * A free-text fallback handles summaries like
 *   "Increase FL-208 flange bolt torque 12 → 14 Nm".
 */

/** Equipment / part tags such as FL-208, P-101, V-201, TW-3. */
export const TAG_PATTERN = /\b[A-Z]{1,4}-\d{1,4}[A-Z]?\b/g;

/**
 * Parameter synonyms. The key is the canonical name; values are words that
 * mean the same thing in SOP prose. Unknown parameters fall back to their
 * own name.
 */
export const PARAMETER_SYNONYMS = {
  torque: ['torque', 'torqued', 'tighten', 'tightening', 'tightened'],
  opening: ['opening', 'open', 'opened', 'position', 'valve position'],
  pressure: ['pressure', 'psi', 'bar setpoint'],
  temperature: ['temperature', 'temp'],
  flow: ['flow', 'flow rate', 'flowrate'],
  speed: ['speed', 'rpm', 'turret speed'],
  force: ['force', 'compression force', 'main force'],
  interval: ['interval', 'frequency', 'every'],
};

/** Unit spellings that mean the same thing, normalised to one key. */
const UNIT_ALIASES = {
  nm: 'nm',
  'n·m': 'nm',
  'n-m': 'nm',
  'ft·lb': 'ftlb',
  'ft-lb': 'ftlb',
  'ft-lbs': 'ftlb',
  ftlb: 'ftlb',
  'lb-ft': 'ftlb',
  'in·lb': 'inlb',
  'in-lb': 'inlb',
  'in-lbs': 'inlb',
  inlb: 'inlb',
  'lb-in': 'inlb',
  kn: 'kn',
  '°f': 'f',
  f: 'f',
  degf: 'f',
  '%': '%',
  percent: '%',
  pct: '%',
  bar: 'bar',
  psi: 'psi',
  '°c': 'c',
  c: 'c',
  degc: 'c',
  rpm: 'rpm',
  'l/min': 'l/min',
  lpm: 'l/min',
  h: 'h',
  hr: 'h',
  hours: 'h',
  days: 'd',
  d: 'd',
};

export function normaliseUnit(unit) {
  if (!unit) return null;
  const key = unit.trim().toLowerCase();
  return UNIT_ALIASES[key] ?? key;
}

/** Find the canonical parameter name for a word, e.g. 'tightening' → 'torque'. */
export function canonicalParameter(word) {
  const lower = String(word || '').trim().toLowerCase();
  for (const [name, synonyms] of Object.entries(PARAMETER_SYNONYMS)) {
    if (name === lower || synonyms.includes(lower)) return name;
  }
  return lower;
}

/** All words that count as a mention of the parameter. */
export function parameterTerms(parameter) {
  const name = canonicalParameter(parameter);
  return PARAMETER_SYNONYMS[name] ?? [name];
}

/**
 * Parse a value such as "12 Nm", "40%", "2.5 bar" or "12".
 * Returns null when there is no number.
 */
export function parseValue(raw, fallbackUnit = null) {
  if (raw == null) return null;
  const match = String(raw).match(/(-?\d+(?:[.,]\d+)?)\s*(%|°\s?[cf]|[a-z·/\-]+)?/i);
  if (!match) return null;
  const unit = normaliseUnit(match[2]?.replace(/\s/g, '')) ?? normaliseUnit(fallbackUnit);
  return { number: Number(match[1].replace(',', '.')), unit, raw: String(raw).trim() };
}

/**
 * Build facts from a change table.
 * `rows` is an array of string arrays; the first row is the header.
 * Header names are matched loosely (Item/Tag/Equipment, Parameter, From/Old,
 * To/New, Line/System/Group, Unit).
 */
export function factsFromTable(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const header = rows[0].map((cell) => String(cell).trim().toLowerCase());
  const col = (...names) => header.findIndex((h) => names.some((n) => h.startsWith(n)));
  const iItem = col('item', 'tag', 'equipment', 'part');
  const iParam = col('parameter', 'param', 'property');
  const iFrom = col('from', 'old', 'current');
  const iTo = col('to', 'new', 'target');
  const iGroup = col('line', 'system', 'group', 'area');
  const iUnit = col('unit');
  if (iItem < 0 || iParam < 0 || iFrom < 0 || iTo < 0) return [];

  return rows
    .slice(1)
    .map((row) => {
      const unit = iUnit >= 0 ? row[iUnit] : null;
      const from = parseValue(row[iFrom], unit);
      const to = parseValue(row[iTo], unit);
      const entity = String(row[iItem] ?? '').trim();
      if (!entity || !from || !to) return null;
      // A unit written only on one side ("12 → 14 Nm") applies to both.
      if (!from.unit && to.unit) from.unit = to.unit;
      if (!to.unit && from.unit) to.unit = from.unit;
      const groups = iGroup >= 0 && row[iGroup] ? [String(row[iGroup]).trim()] : [];
      return { entity, parameter: canonicalParameter(row[iParam]), from, to, groups };
    })
    .filter(Boolean);
}

/**
 * Free-text fallback: "Increase FL-208 flange bolt torque 12 → 14 Nm".
 * Finds the first tag, the first known parameter word, and a
 * "<number> (unit)? (→|->|to) <number> (unit)?" pair.
 */
export function factsFromText(summary) {
  const text = String(summary || '');
  const tag = text.match(TAG_PATTERN)?.[0];
  const pair = text.match(
    /(-?\d+(?:\.\d+)?)\s*(%|°\s?[cf]|[a-z·/]+(?:-[a-z]+)?)?\s*(?:→|->|to)\s*(-?\d+(?:\.\d+)?)\s*(%|°\s?[cf]|[a-z·/]+(?:-[a-z]+)?)?/i,
  );
  if (!tag || !pair) return [];

  const lower = text.toLowerCase();
  let parameter = null;
  for (const [name, synonyms] of Object.entries(PARAMETER_SYNONYMS)) {
    if ([name, ...synonyms].some((word) => new RegExp(`\\b${word}\\b`).test(lower))) {
      parameter = name;
      break;
    }
  }
  if (!parameter) return [];

  const unit = normaliseUnit((pair[4] || pair[2])?.replace(/\s/g, ''));
  const groups = [...text.matchAll(/\b(Line\s+\d+|Unit\s+\d+|Area\s+\d+)\b/gi)].map((m) => m[1]);
  return [
    {
      entity: tag,
      parameter,
      from: { number: Number(pair[1]), unit, raw: `${pair[1]}${pair[2] ? ` ${pair[2]}` : ''}` },
      to: { number: Number(pair[3]), unit, raw: `${pair[3]}${pair[4] ? ` ${pair[4]}` : ''}` },
      groups,
    },
  ];
}

/**
 * Extract facts from an ECO: use the first table in the description that
 * parses as a change table, otherwise fall back to the summary text.
 * `descriptionAdf` is the Jira description in ADF.
 */
export function factsFromEco({ summary, descriptionAdf }) {
  for (const rows of tablesFromAdf(descriptionAdf)) {
    const facts = factsFromTable(rows);
    if (facts.length > 0) return facts;
  }
  return factsFromText(summary);
}

/** Collect every table in an ADF document as arrays of cell strings. */
function tablesFromAdf(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'table') {
    out.push(
      (node.content || []).map((row) => (row.content || []).map((cell) => cellText(cell))),
    );
    return out;
  }
  for (const child of node.content || []) tablesFromAdf(child, out);
  return out;
}

function cellText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.text || '';
  return (node.content || []).map(cellText).join(' ').trim();
}
