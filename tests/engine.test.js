import { describe, it, expect } from 'vitest';
import { doc, paragraph, table, orderedList, heading } from '../src/core/adf.js';
import { factsFromEco, factsFromTable, factsFromText, parseValue } from '../src/core/facts.js';
import { splitUnits } from '../src/core/sections.js';
import { analyzePage, mentionsValue, pageStatus, scoreUnit } from '../src/core/staleness.js';
import { PAGES, ECOS, ecoDescription } from '../src/seed/plant.js';

const page = (slug) => PAGES.find((p) => p.slug === slug);
const torqueFacts = factsFromEco({ summary: ECOS[0].summary, descriptionAdf: ecoDescription(ECOS[0]) });
const valveFacts = factsFromEco({ summary: ECOS[1].summary, descriptionAdf: ecoDescription(ECOS[1]) });

describe('facts', () => {
  it('parses values and units', () => {
    expect(parseValue('12 Nm')).toEqual({ number: 12, unit: 'nm', raw: '12 Nm' });
    expect(parseValue('40%')).toMatchObject({ number: 40, unit: '%' });
    expect(parseValue('2.5 bar')).toMatchObject({ number: 2.5, unit: 'bar' });
    expect(parseValue('n/a')).toBeNull();
  });

  it('reads the change table in an ECO description', () => {
    expect(torqueFacts).toEqual([
      {
        entity: 'FL-208',
        parameter: 'torque',
        from: { number: 12, unit: 'nm', raw: '12 Nm' },
        to: { number: 14, unit: 'nm', raw: '14 Nm' },
        groups: ['Line 2'],
      },
    ]);
    expect(valveFacts[0]).toMatchObject({ entity: 'V-201', parameter: 'opening', from: { number: 40, unit: '%' } });
  });

  it('shares a unit written on one side only', () => {
    const [fact] = factsFromTable([
      ['Tag', 'Parameter', 'Old', 'New'],
      ['P-101', 'Pressure', '3.5', '4 bar'],
    ]);
    expect(fact.from.unit).toBe('bar');
  });

  it('falls back to the summary text', () => {
    const [fact] = factsFromText('Increase FL-208 flange bolt torque 12 → 14 Nm (Line 2)');
    expect(fact).toMatchObject({ entity: 'FL-208', parameter: 'torque', groups: ['Line 2'] });
    expect(fact.from).toMatchObject({ number: 12, unit: 'nm' });
    expect(factsFromText('Tidy up the break room')).toEqual([]);
  });
});

describe('sections', () => {
  it('splits steps, paragraphs and table rows with headings', () => {
    const units = splitUnits(page('sop-017').adf);
    expect(units.map((u) => u.kind)).toEqual(['paragraph', 'listItem', 'listItem', 'listItem', 'listItem', 'listItem']);
    expect(units[4]).toMatchObject({ label: 'Procedure · Step 4', heading: 'Procedure' });

    const rows = splitUnits(page('wi-line2-assembly').adf).filter((u) => u.kind === 'tableRow');
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ text: 'FL-208 | M8 | 12 | TW-3', headerCells: ['Item', 'Bolt', 'Torque (Nm)', 'Tool'] });
  });
});

describe('value matching', () => {
  it('does not match numbers inside tags or bigger numbers', () => {
    const v = { number: 12, unit: 'nm' };
    expect(mentionsValue('gauge PG-12 reads zero', v)).toBe(false);
    expect(mentionsValue('torque to 120 Nm', v)).toBe(false);
    expect(mentionsValue('torque to 12 Nm', v)).toBe(true);
    expect(mentionsValue('torque to 12Nm', v)).toBe(true);
  });

  it('accepts a bare number when the header carries the unit', () => {
    expect(mentionsValue('FL-208 | M8 | 12', { number: 12, unit: 'nm' }, 'Torque (Nm)')).toBe(true);
    expect(mentionsValue('FL-208 | M8 | 12', { number: 12, unit: 'nm' }, 'Length (mm)')).toBe(false);
  });
});

describe('torque change on FL-208', () => {
  const findingsFor = (slug) => analyzePage(page(slug), torqueFacts).findings;

  it('flags the exact SOP step as stale and suggests the rewrite', () => {
    const [top] = findingsFor('sop-017');
    expect(top).toMatchObject({ bucket: 'stale', label: 'Procedure · Step 4', score: 1 });
    expect(top.suggestion).toBe('Torque FL-208 M8 bolts to 14 Nm in a star pattern.');
  });

  it('does not flag steps that mention other tools or gauges', () => {
    const labels = findingsFor('sop-017').map((f) => f.label);
    expect(labels).not.toContain('Procedure · Step 1'); // PG-12
    expect(labels).not.toContain('Procedure · Step 5'); // TW-3
  });

  it('flags only the FL-208 row of a shared torque table', () => {
    const result = analyzePage(page('wi-line2-assembly'), torqueFacts);
    const stale = result.findings.filter((f) => f.bucket === 'stale');
    expect(stale).toHaveLength(1);
    expect(stale[0].text).toBe('FL-208 | M8 | 12 | TW-3');
    expect(stale[0].suggestion).toBe('FL-208 | M8 | 14 | TW-3');
    // FL-208A (look-alike tag) and FL-305 share the torque but are different
    // equipment: suggested as related, never flagged.
    expect(result.siblings.map((s) => s.tag)).toEqual(['FL-208A', 'FL-305']);
  });

  it('sends implied group statements to review', () => {
    const [top] = findingsFor('sop-022');
    expect(top).toMatchObject({ bucket: 'review', score: 0.7 });
    expect(top.evidence.entity).toBe('group');
  });

  it('treats a parts-list mention as mention only', () => {
    expect(pageStatus(findingsFor('pm-checklist-line2'))).toBe('mention');
  });

  it('ignores unrelated SOPs and generic training text', () => {
    expect(findingsFor('sop-009')).toEqual([]);
    expect(findingsFor('training-torque')).toEqual([]);
    expect(findingsFor('sop-031')).toEqual([]);
  });

  it('recognises a section that already has the new value', () => {
    const updated = { id: 'x', title: 'SOP-017 Flange assembly (FL-208)', adf: doc(orderedList('Torque FL-208 M8 bolts to 14 Nm.')) };
    expect(analyzePage(updated, torqueFacts).findings[0].bucket).toBe('up-to-date');
  });

  it('ties heading-only mentions to the entity with lower confidence', () => {
    const adf = doc(heading(2, 'FL-208 re-assembly'), orderedList('Tighten bolts to 12 Nm.'));
    const [top] = analyzePage({ id: 'h', title: 'Misc', adf }, torqueFacts).findings;
    expect(top).toMatchObject({ bucket: 'review', score: 0.75 });
  });
});

describe('valve opening change on V-201', () => {
  it('flags the V-201 row and suggests V-203 and V-204 as related', () => {
    const result = analyzePage(page('sop-031'), valveFacts);
    const stale = result.findings.filter((f) => f.bucket === 'stale');
    expect(stale.map((f) => f.text)).toEqual(['V-201 | Cooling water supply | 40']);
    expect(stale[0].suggestion).toBe('V-201 | Cooling water supply | 55');
    expect(result.siblings.map((s) => s.tag)).toEqual(['V-203', 'V-204']);
  });

  it('does not treat other valves or pressures as V-201', () => {
    expect(analyzePage(page('sop-009'), valveFacts).findings).toEqual([]);
  });
});

describe('every demo page behaves as designed for the torque change', () => {
  const expected = {
    'sop-017': 'stale',
    'wi-line2-assembly': 'stale',
    'sop-022': 'review',
    'pm-checklist-line2': 'mention',
    'equipment-register-line2': 'mention',
    'sop-031': 'none',
    'sop-009': 'none',
    'training-torque': 'none',
  };
  for (const [slug, status] of Object.entries(expected)) {
    it(`${slug} → ${status}`, () => {
      const { findings } = analyzePage(page(slug), torqueFacts);
      expect(findings.length ? pageStatus(findings) : 'none').toBe(status);
    });
  }
});

describe('scoreUnit', () => {
  it('ignores document ids when deciding "other equipment"', () => {
    const unit = splitUnits(doc(paragraph('Per SOP-017, torque FL-208 to 12 Nm.')))[0];
    expect(scoreUnit(unit, torqueFacts[0]).bucket).toBe('stale');
  });

  it('builds a table helper that splitUnits can read', () => {
    const units = splitUnits(doc(table(['Tag', 'Torque (Nm)'], ['FL-208', '12'])));
    expect(units[0].kind).toBe('tableRow');
  });
});
