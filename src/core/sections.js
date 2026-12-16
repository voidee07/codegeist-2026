/**
 * Split a Confluence page (ADF) into "units": the smallest pieces a reviewer
 * would point at when saying "this line is wrong".
 *
 *   - paragraph       a top-level paragraph
 *   - listItem        one step in a numbered or bulleted list
 *   - tableRow        one data row of a table (header cells kept as context)
 *
 * Each unit remembers the heading it sits under, so a step that only says
 * "torque to 12 Nm" under the heading "FL-208 assembly" can still be tied to
 * FL-208, with lower confidence.
 */
import { adfText } from './adf.js';

/**
 * @param {object} adf   Confluence page body in ADF
 * @returns {Array<{id: string, kind: string, text: string, heading: string|null,
 *                  headerCells: string[]|null, label: string}>}
 */
export function splitUnits(adf) {
  const units = [];
  const state = { heading: null, listCounter: 0, tableCounter: 0 };
  walk(adf, units, state);
  return units;
}

function walk(node, units, state) {
  if (!node || !Array.isArray(node.content)) return;
  for (const child of node.content) {
    switch (child.type) {
      case 'heading':
        state.heading = adfText(child);
        break;

      case 'paragraph': {
        const text = adfText(child);
        if (text) {
          units.push(makeUnit(units, 'paragraph', text, state.heading, null, 'Paragraph'));
        }
        break;
      }

      case 'orderedList':
      case 'bulletList': {
        state.listCounter += 1;
        (child.content || []).forEach((item, index) => {
          const text = adfText(item);
          if (!text) return;
          const label = child.type === 'orderedList' ? `Step ${index + 1}` : `Bullet ${index + 1}`;
          units.push(makeUnit(units, 'listItem', text, state.heading, null, label));
        });
        break;
      }

      case 'table': {
        state.tableCounter += 1;
        const rows = child.content || [];
        const isHeaderRow = (row) =>
          (row.content || []).length > 0 && row.content.every((cell) => cell.type === 'tableHeader');
        const headerCells = rows.length && isHeaderRow(rows[0]) ? rows[0].content.map(adfText) : null;
        rows.forEach((row, index) => {
          if (index === 0 && headerCells) return;
          const cells = (row.content || []).map(adfText);
          const text = cells.join(' | ');
          if (!text.replace(/\|/g, '').trim()) return;
          // Label rows by their first cell ("Row FL-208") because that's how people refer to them.
          const label = `Table ${state.tableCounter}, row ${cells[0] || index}`;
          units.push(makeUnit(units, 'tableRow', text, state.heading, headerCells, label));
        });
        break;
      }

      // Panels, expands, layouts and similar containers: look inside them.
      default:
        walk(child, units, state);
    }
  }
}

function makeUnit(units, kind, text, heading, headerCells, label) {
  return {
    id: `u${units.length + 1}`,
    kind,
    text,
    heading,
    headerCells,
    label: heading ? `${heading} · ${label}` : label,
  };
}
