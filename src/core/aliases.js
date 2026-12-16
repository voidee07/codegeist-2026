/**
 * Tag aliases from an equipment register.
 *
 * Plants name the same equipment several ways: FL-208 on drawings,
 * "Flange 208" on the floor. A register table with a Tag column and an
 * alias column ("Also known as", "Alias", "Other names") maps them:
 *
 *   | Tag    | Also known as          | ... |
 *   | FL-208 | Flange 208; Header FL  |     |
 *
 * Spacing and dash variants of the tag itself (FL208, FL 208) are handled
 * by the matcher and need no alias.
 */
import { splitUnits } from './sections.js';

const TAG_HEADER = /^(tag|item|equipment|asset)/i;
const ALIAS_HEADER = /(also known as|alias|other names?|aka)/i;

export const squashTag = (tag) => String(tag).toUpperCase().replace(/[-\s]/g, '');

/** { FL208: ['Flange 208'] } from every register table in a page. */
export function aliasesFromAdf(adf) {
  const map = {};
  for (const unit of splitUnits(adf)) {
    if (unit.kind !== 'tableRow' || !unit.headerCells?.length) continue;
    const iTag = unit.headerCells.findIndex((h) => TAG_HEADER.test(h.trim()));
    const iAlias = unit.headerCells.findIndex((h) => ALIAS_HEADER.test(h));
    if (iTag < 0 || iAlias < 0) continue;
    const cells = unit.text.split(' | ');
    const tag = cells[iTag]?.trim();
    const aliases = (cells[iAlias] || '')
      .split(/[;,/]/)
      .map((a) => a.trim())
      .filter((a) => a.length >= 3 && a !== '-');
    if (tag && aliases.length) map[squashTag(tag)] = [...new Set([...(map[squashTag(tag)] || []), ...aliases])];
  }
  return map;
}

export function mergeAliasMaps(...maps) {
  const out = {};
  for (const map of maps) {
    for (const [tag, aliases] of Object.entries(map || {})) out[tag] = [...new Set([...(out[tag] || []), ...aliases])];
  }
  return out;
}

/** Facts with their aliases attached. */
export function applyAliases(facts, map) {
  return facts.map((fact) => ({ ...fact, aliases: map[squashTag(fact.entity)] || fact.aliases || [] }));
}
