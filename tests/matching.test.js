import { describe, it, expect } from 'vitest';
import { doc, paragraph } from '../src/core/adf.js';
import { factsFromEco, factsFromText } from '../src/core/facts.js';
import { analyzePage } from '../src/core/staleness.js';
import { aliasesFromAdf, applyAliases } from '../src/core/aliases.js';
import { aliasQueries } from '../src/core/candidates.js';
import { convert, findConverted } from '../src/core/units.js';
import { PAGES, ECOS, ecoDescription } from '../src/seed/plant.js';
import { PHARMA_PAGES, PHARMA_ECOS } from '../src/seed/pharma.js';

const factsOf = (eco) => factsFromEco({ summary: eco.summary, descriptionAdf: ecoDescription(eco) });
const page = (pages, slug) => ({ id: slug, ...pages.find((p) => p.slug === slug) });
const register = page(PAGES, 'equipment-register-line2');
const torque = applyAliases(factsOf(ECOS[0]), aliasesFromAdf(register.adf));
const one = (text, facts = torque) =>
  analyzePage({ id: 'x', title: 'Misc', adf: doc(paragraph(text)) }, facts).findings[0]?.bucket ?? 'none';

describe('register aliases', () => {
  it('reads aliases from the register and skips placeholders', () => {
    const map = aliasesFromAdf(register.adf);
    expect(map.FL208).toEqual(['Flange 208']);
    expect(map.V203).toBeUndefined();
    expect(torque[0].aliases).toEqual(['Flange 208']);
  });

  it('matches the alias with any spacing or dash, but not a different number', () => {
    expect(one('Flange 208 bolts: torque to 12 Nm.')).toBe('stale');
    expect(one('flange-208 bolts: torque to 12 Nm.')).toBe('stale');
    expect(one('Flange 2080 bolts: torque to 12 Nm.')).toBe('none');
    expect(one('Flange 208 bolts: torque to 12 Nm.', factsOf(ECOS[0]))).toBe('none'); // no register, no alias
  });

  it('flags the handover note and labels the evidence as an alias', () => {
    const { findings } = analyzePage(page(PAGES, 'handover-line2'), torque);
    expect(findings[0].bucket).toBe('stale');
    expect(findings[0].evidence.viaAlias).toBe(true);
    expect(findings[0].suggestion).toContain('torque to 14 Nm');
  });

  it('searches for each alias', () => {
    expect(aliasQueries(torque)).toEqual(['type = page AND text ~ "\\"Flange 208\\""']);
  });
});

describe('unit conversion', () => {
  it('converts torque, pressure and temperature', () => {
    expect(convert(12, 'nm', 'ftlb')).toBeCloseTo(8.85, 2);
    expect(convert(2, 'bar', 'psi')).toBeCloseTo(29.0, 1);
    expect(convert(60, 'c', 'f')).toBe(140);
    expect(convert(140, 'f', 'c')).toBe(60);
    expect(convert(12, 'nm', 'bar')).toBeNull();
  });

  it('matches within 2 % and not beyond', () => {
    const from = { number: 12, unit: 'nm' };
    expect(findConverted('torque to 8.85 ft-lb', from)?.raw).toBe('8.85');
    expect(findConverted('torque to 8.9 ft·lb', from)?.raw).toBe('8.9');
    expect(findConverted('torque to 9.5 ft-lb', from)).toBeNull();
    expect(findConverted('torque to 8.85 Nm', from)).toBeNull();
  });

  it('flags the US tool card and rewrites in ft·lb', () => {
    const { findings } = analyzePage(page(PAGES, 'tool-card-fl208'), torque);
    const stale = findings.filter((f) => f.bucket === 'stale');
    expect(stale.map((f) => f.text)).toEqual(['Torque FL-208 bolts to 8.85 ft-lb in a star pattern.']);
    expect(stale[0].suggestion).toBe('Torque FL-208 bolts to 10.33 ft-lb in a star pattern.');
    expect(stale[0].evidence.converted).toBe('8.85 ft·lb');
  });

  it('flags the °F operator card in the pharma profile', () => {
    const { findings } = analyzePage(page(PHARMA_PAGES, 'card-fbd-01-us'), factsOf(PHARMA_ECOS[0]));
    expect(findings[0].bucket).toBe('stale');
    expect(findings[0].suggestion).toBe('FBD-01 inlet air temperature: 149 °F.');
  });

  it('parses ft-lb and °F in a change summary', () => {
    const [fact] = factsFromText('Change FL-208 torque 8.85 → 10.33 ft-lb');
    expect(fact.from.unit).toBe('ftlb');
    expect(one('Torque FL-208 to 12 Nm.', [fact])).toBe('stale');
  });
});

describe('ranges', () => {
  it('a range containing the old value is review, not stale', () => {
    expect(one('Torque FL-208 bolts to 10–14 Nm.')).toBe('review');
    expect(one('Torque Flange 208 bolts to 12-16 Nm.')).toBe('review');
  });
});
