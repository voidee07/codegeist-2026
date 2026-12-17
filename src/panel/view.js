/**
 * Presentation helpers for the Jira panel: plain-language locations and
 * document order, so a reviewer can find the line on the page.
 */

/**
 * "Procedure · Step 4"      → "Step 4 under “Procedure”"
 * "Table 1, row FL-208"     → "Table row “FL-208”"
 * "Inspection · Bullet 2"   → "Bullet point 2 under “Inspection”"
 * "Paragraph"               → "Paragraph"
 */
export function friendlyWhere(label = '') {
  const parts = String(label).split(' · ');
  const tail = parts.pop();
  const heading = parts.join(' · ');
  let where = tail;
  let m;
  if ((m = tail.match(/^Step (\d+)$/))) where = `Step ${m[1]}`;
  else if ((m = tail.match(/^Bullet (\d+)$/))) where = `Bullet point ${m[1]}`;
  else if ((m = tail.match(/^Table \d+, row (.+)$/))) where = `Table row “${m[1]}”`;
  return heading ? `${where} under “${heading}”` : where;
}

/** Position of a finding on its page, from its id (pageId:u12:entity:parameter). */
export function documentOrder(findingId = '') {
  const unit = String(findingId).split(':')[1] || '';
  const n = Number(unit.replace(/^u/, ''));
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
}
