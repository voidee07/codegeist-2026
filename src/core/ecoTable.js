/**
 * Edit the change table in an ECO description: add related equipment as a
 * new row that copies an existing row (same parameter, from, to, line).
 *
 * Only ever adds rows the user confirmed; never removes or rewrites rows.
 */
import { factsFromTable, canonicalParameter } from './facts.js';
import { paragraph } from './adf.js';
import { squashTag } from './aliases.js';

const TAG = /^[A-Z]{1,4}-\d{1,4}[A-Z]?$/;

export function normaliseTag(raw) {
  const value = String(raw || '').trim().toUpperCase().replace(/\s+/g, '-');
  const match = value.match(/^([A-Z]{1,4})-?(\d{1,4}[A-Z]?)$/);
  return match ? `${match[1]}-${match[2]}` : null;
}

const cellText = (node) =>
  !node ? '' : node.type === 'text' ? node.text || '' : (node.content || []).map(cellText).join(' ').trim();

function findChangeTable(node) {
  if (!node || typeof node !== 'object') return null;
  if (node.type === 'table') {
    const rows = (node.content || []).map((row) => (row.content || []).map(cellText));
    return factsFromTable(rows).length ? { node, rows } : null;
  }
  for (const child of node.content || []) {
    const found = findChangeTable(child);
    if (found) return found;
  }
  return null;
}

/**
 * Returns { adf, added: [tags], already: [tags], invalid: [inputs] } or
 * { error } if the description has no change table / no row to copy.
 */
export function addEquipmentRows(descriptionAdf, { tags, entity, parameter }) {
  const adf = structuredClone(descriptionAdf);
  const table = findChangeTable(adf);
  if (!table) return { error: 'The change has no change table to add rows to.' };

  const header = table.rows[0].map((h) => h.trim().toLowerCase());
  const iItem = header.findIndex((h) => /^(item|tag|equipment|part)/.test(h));
  const iParam = header.findIndex((h) => /^(parameter|param|property)/.test(h));

  const rowMatches = (cells, tag, param) =>
    squashTag(cells[iItem] || '') === squashTag(tag) &&
    (!param || canonicalParameter(cells[iParam]) === canonicalParameter(param));

  // Source rows to copy: the related entity's rows (for one parameter, or all).
  const sourceIdx = table.rows
    .map((cells, i) => (i > 0 && (!entity || rowMatches(cells, entity, parameter)) ? i : -1))
    .filter((i) => i > 0);
  if (!sourceIdx.length) return { error: `No row for ${entity}${parameter ? ` ${parameter}` : ''} in the change table.` };

  const added = [];
  const already = [];
  const invalid = [];
  for (const raw of tags) {
    const tag = normaliseTag(raw);
    if (!tag || !TAG.test(tag)) {
      invalid.push(String(raw));
      continue;
    }
    let addedAny = false;
    for (const i of sourceIdx) {
      const param = table.rows[i][iParam];
      if (table.rows.some((cells, j) => j > 0 && rowMatches(cells, tag, param))) continue;
      const row = structuredClone(table.node.content[i]);
      row.content[iItem] = { ...row.content[iItem], content: [paragraph(tag)] };
      table.node.content.push(row);
      table.rows.push(table.rows[i].map((c, k) => (k === iItem ? tag : c)));
      addedAny = true;
    }
    (addedAny ? added : already).push(tag);
  }
  return { adf, added, already, invalid };
}
