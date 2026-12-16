import { describe, it, expect } from 'vitest';
import { doc, paragraph, orderedList, bulletList } from '../src/core/adf.js';
import { factsFromEco, factsFromText, parseValue } from '../src/core/facts.js';
import { analyzePage, mentionsValue, pageStatus } from '../src/core/staleness.js';
import { ecoDescription } from '../src/seed/plant.js';
import { PHARMA_PAGES, PHARMA_ECOS } from '../src/seed/pharma.js';
import { PROFILES, resolveProfiles, DEMO_SPACE_KEYS } from '../src/seed/profiles.js';

const factsOf = (eco) => factsFromEco({ summary: eco.summary, descriptionAdf: ecoDescription(eco) });
const page = (slug) => PHARMA_PAGES.find((p) => p.slug === slug);
const status = (slug, facts) => {
  const { findings } = analyzePage(page(slug), facts);
  return findings.length ? pageStatus(findings) : 'none';
};

const tempFacts = factsOf(PHARMA_ECOS[0]);
const pressFacts = factsOf(PHARMA_ECOS[1]);

describe('profiles', () => {
  it('resolves profile names from free text', () => {
    expect(resolveProfiles()).toEqual(['assembly']);
    expect(resolveProfiles('pharma')).toEqual(['pharma']);
    expect(resolveProfiles('the tablet one')).toEqual(['assembly']);
    expect(resolveProfiles('tablet')).toEqual(['pharma']);
    expect(resolveProfiles('both')).toEqual(['assembly', 'pharma']);
  });

  it('uses distinct spaces and unique page titles per profile', () => {
    expect(new Set(DEMO_SPACE_KEYS).size).toBe(DEMO_SPACE_KEYS.length);
    for (const profile of Object.values(PROFILES)) {
      const titles = profile.pages.map((p) => p.title);
      expect(new Set(titles).size).toBe(titles.length);
    }
  });

  it('every demo change parses into facts', () => {
    for (const profile of Object.values(PROFILES)) {
      for (const eco of profile.ecos) expect(factsOf(eco).length).toBeGreaterThan(0);
    }
  });
});

describe('pharma: parsing', () => {
  it('reads °C and kN units and two-row changes', () => {
    expect(tempFacts[0]).toMatchObject({ entity: 'FBD-01', parameter: 'temperature', from: { number: 60, unit: 'c' } });
    expect(pressFacts.map((f) => `${f.parameter}:${f.from.number}${f.from.unit}`)).toEqual(['force:12kn', 'speed:40rpm']);
  });

  it('parses decimal commas and °C in the summary fallback', () => {
    expect(parseValue('2,5 bar')).toMatchObject({ number: 2.5, unit: 'bar' });
    const [fact] = factsFromText('Raise FBD-01 inlet air temperature 60 °C → 65 °C');
    expect(fact).toMatchObject({ entity: 'FBD-01', parameter: 'temperature', to: { number: 65, unit: 'c' } });
  });
});

describe('pharma: drying temperature change on FBD-01', () => {
  it('flags the SOP step and the BMR row, not the other dryer', () => {
    expect(status('sop-ph-101', tempFacts)).toBe('stale');
    const bmr = analyzePage(page('bmr-granulation'), tempFacts);
    expect(bmr.findings.filter((f) => f.bucket === 'stale').map((f) => f.text)).toEqual([
      'Drying | FBD-01 | Inlet air temperature | 60 °C',
    ]);
    expect(bmr.siblings.map((s) => s.tag)).toEqual(['FBD-02']);
  });

  it('sends a validated range containing the old value to review', () => {
    const [top] = analyzePage(page('pq-fbd-01'), tempFacts).findings;
    expect(top.bucket).toBe('review');
    expect(top.evidence.range).toBe(true);
  });

  it('sends a history line stating old and new values to review', () => {
    const { findings } = analyzePage(page('history-fbd-01'), tempFacts);
    expect(findings.map((f) => f.bucket)).toEqual(['review', 'review']);
  });

  it('ignores tablet press pages', () => {
    expect(status('sop-ph-210', tempFacts)).toBe('none');
    expect(status('press-matrix', tempFacts)).toBe('none');
  });
});

describe('pharma: TP-01 force and speed change', () => {
  it('flags the force step as stale and the untagged speed step for review', () => {
    const { findings } = analyzePage(page('sop-ph-210'), pressFacts);
    const byLabel = Object.fromEntries(findings.map((f) => [`${f.label}|${f.parameter}`, f.bucket]));
    expect(byLabel['Set-up · Step 2|force']).toBe('stale');
    expect(byLabel['Set-up · Step 3|speed']).toBe('review'); // TP-01 only in the title
    expect(Object.keys(byLabel).some((k) => k.startsWith('Set-up · Step 4'))).toBe(false); // 2 kN pre-compression
  });

  it('flags both parameters on the TP-01 row and suggests TP-02 once per parameter', () => {
    const result = analyzePage(page('press-matrix'), pressFacts);
    const stale = result.findings.filter((f) => f.bucket === 'stale');
    expect(stale.map((f) => f.parameter).sort()).toEqual(['force', 'speed']);
    expect(stale.map((f) => f.suggestion).sort()).toEqual([
      'TP-01 | Paracetamol 500 | 12 | 35',
      'TP-01 | Paracetamol 500 | 14 | 40',
    ]);
    expect(result.siblings.map((s) => `${s.tag}:${s.parameter}`)).toEqual(['TP-02:force', 'TP-02:speed']);
  });

  it('recognises a lowercase tag as a mention', () => {
    expect(status('line-clearance-tableting', pressFacts)).toBe('mention');
  });

  it('ignores generic training ranges', () => {
    expect(status('training-compression', pressFacts)).toBe('none');
  });
});

describe('edge cases', () => {
  const [torque] = factsFromText('Increase FL-208 flange bolt torque 12 → 14 Nm');
  const one = (text) => analyzePage({ id: 'x', title: 'Misc', adf: doc(paragraph(text)) }, [torque]).findings[0]?.bucket ?? 'none';

  it('matches spacing and case variants of the tag', () => {
    expect(one('Torque FL 208 bolts to 12 Nm.')).toBe('stale');
    expect(one('Torque fl-208 bolts to 12 Nm.')).toBe('stale');
    expect(one('Torque FL208 bolts to 12 Nm.')).toBe('stale');
  });

  it('does not match longer or suffixed tags', () => {
    expect(one('Torque FL-2080 bolts to 12 Nm.')).toBe('none');
    expect(one('Torque FL-208A bolts to 12 Nm.')).toBe('none');
  });

  it('does not match the value with a different unit or as part of a bigger number', () => {
    expect(one('FL-208 bolt length 12 mm, torque per drawing.')).toBe('mention');
    expect(one('Torque FL-208 bolts to 120 Nm.')).toBe('mention');
    expect(one('Torque FL-208 bolts to 12.5 Nm.')).toBe('mention');
  });

  it('treats a range bound as review', () => {
    expect(one('Torque FL-208 bolts to 12–14 Nm.')).toBe('review');
    expect(one('Torque FL-208 bolts to 10 to 12 Nm.')).toBe('review');
  });

  it('reads numbered and bulleted lists the same way', () => {
    const facts = [torque];
    const a = analyzePage({ id: 'a', title: 'A', adf: doc(orderedList('Torque FL-208 to 12 Nm.')) }, facts);
    const b = analyzePage({ id: 'b', title: 'B', adf: doc(bulletList('Torque FL-208 to 12 Nm.')) }, facts);
    expect(a.findings[0].bucket).toBe(b.findings[0].bucket);
  });

  it('does not mistake 12 inside a decimal for the old value', () => {
    expect(mentionsValue('set to 2.12 Nm', { number: 12, unit: 'nm' })).toBe(false);
  });
});
