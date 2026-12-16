/**
 * Small helpers for Atlassian Document Format (ADF), the JSON format that
 * Jira descriptions and Confluence pages use in the v2 REST APIs.
 *
 * Builders (doc, heading, paragraph, ...) let the seed data and tests create
 * realistic documents. `adfText` flattens any ADF node to plain text.
 */

/** Plain text node. */
export const text = (value) => ({ type: 'text', text: value });

/** Top-level document node. */
export const doc = (...content) => ({ type: 'doc', version: 1, content });

export const heading = (level, value) => ({
  type: 'heading',
  attrs: { level },
  content: [text(value)],
});

export const paragraph = (value) => ({ type: 'paragraph', content: [text(value)] });

/** Ordered list. Each item is a string, rendered as one paragraph. */
export const orderedList = (...items) => ({
  type: 'orderedList',
  content: items.map((item) => ({ type: 'listItem', content: [paragraph(item)] })),
});

export const bulletList = (...items) => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [paragraph(item)] })),
});

/**
 * Table. The first row is the header; each row is an array of cell strings.
 */
export const table = (header, ...rows) => ({
  type: 'table',
  content: [
    {
      type: 'tableRow',
      content: header.map((cell) => ({ type: 'tableHeader', content: [paragraph(cell)] })),
    },
    ...rows.map((row) => ({
      type: 'tableRow',
      content: row.map((cell) => ({ type: 'tableCell', content: [paragraph(String(cell))] })),
    })),
  ],
});

/**
 * Flatten any ADF node to plain text. Block-level children are separated by
 * spaces so words from neighbouring paragraphs or cells don't run together.
 */
export function adfText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.text || '';
  if (node.type === 'hardBreak') return ' ';
  if (!Array.isArray(node.content)) return '';
  return node.content
    .map(adfText)
    .filter((part) => part.length > 0)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
