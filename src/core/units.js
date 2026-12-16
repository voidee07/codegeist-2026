/**
 * Units: spellings per canonical unit and conversions between the unit
 * systems a plant mixes (US tooling cards, imported equipment manuals).
 *
 *   12 Nm   ≈ 8.85 ft·lb      1 Nm  = 0.737562 ft·lb
 *   12 Nm   ≈ 106 in·lb       1 Nm  = 8.85075 in·lb (aerospace task cards)
 *   2 bar   ≈ 29 psi          1 bar = 14.5038 psi
 *   60 °C   = 140 °F          °F    = °C × 9/5 + 32
 *
 * A converted value matches within CONVERSION_TOLERANCE (relative), so a
 * card rounded to "8.9 ft-lb" still matches 12 Nm.
 */

/** Unit spellings to look for after a number, per canonical unit. */
export const UNIT_SPELLINGS = {
  nm: ['nm', 'n·m', 'n-m', 'newton metres', 'newton meters'],
  ftlb: ['ft·lb', 'ft-lb', 'ft-lbs', 'ft·lbf', 'ftlb', 'lb-ft', 'lbf·ft', 'foot-pounds'],
  inlb: ['in·lb', 'in-lb', 'in-lbs', 'in·lbf', 'inlb', 'lb-in', 'lbf·in', 'inch-pounds', 'inch pounds'],
  '%': ['%', 'percent', 'pct'],
  bar: ['bar'],
  psi: ['psi'],
  c: ['°c', '° c', 'degc', 'c'],
  f: ['°f', '° f', 'degf', 'f'],
  kn: ['kn'],
  rpm: ['rpm'],
  'l/min': ['l/min', 'lpm'],
  h: ['h', 'hr', 'hrs', 'hours'],
  d: ['d', 'days'],
};

const LINEAR = {
  nm: { ftlb: 0.737562, inlb: 8.85075 },
  ftlb: { nm: 1 / 0.737562, inlb: 12 },
  inlb: { nm: 1 / 8.85075, ftlb: 1 / 12 },
  bar: { psi: 14.5038 },
  psi: { bar: 1 / 14.5038 },
};

export const CONVERSION_TOLERANCE = 0.02;

/** Convert a number between units, or null if there is no conversion. */
export function convert(number, from, to) {
  if (from === to) return number;
  if (LINEAR[from]?.[to]) return number * LINEAR[from][to];
  if (from === 'c' && to === 'f') return (number * 9) / 5 + 32;
  if (from === 'f' && to === 'c') return ((number - 32) * 5) / 9;
  return null;
}

/** Units a value can be converted to (excluding its own). */
export function convertibleUnits(unit) {
  if (unit === 'c') return ['f'];
  if (unit === 'f') return ['c'];
  return Object.keys(LINEAR[unit] || {});
}

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Find the value written in another unit: "8.85 ft-lb" for 12 Nm.
 * Returns { raw, number, unit, decimals } for the first match, or null.
 */
export function findConverted(text, value) {
  if (!value?.unit) return null;
  const lower = String(text).toLowerCase();
  for (const unit of convertibleUnits(value.unit)) {
    const target = convert(value.number, value.unit, unit);
    const spellings = UNIT_SPELLINGS[unit].map(escapeRegex).join('|');
    const re = new RegExp(`(?<![\\w.,\\-])(\\d+(?:[.,]\\d+)?)\\s*(?:${spellings})(?![a-z])`, 'g');
    for (const match of lower.matchAll(re)) {
      const number = Number(match[1].replace(',', '.'));
      if (Math.abs(number - target) <= Math.abs(target) * CONVERSION_TOLERANCE) {
        const decimals = (match[1].split(/[.,]/)[1] || '').length;
        return { raw: match[1], number, unit, decimals };
      }
    }
  }
  return null;
}

/** The new value expressed like the converted old one ("10.33" ft·lb for 14 Nm). */
export function convertLike(newValue, found) {
  const number = convert(newValue.number, newValue.unit, found.unit);
  return number == null ? null : number.toFixed(found.decimals);
}
