import { describe, it, expect } from 'vitest';
import { addEquipmentRows, normaliseTag } from '../src/core/ecoTable.js';
import { factsFromEco } from '../src/core/facts.js';
import { ecoDescription, ECOS } from '../src/seed/plant.js';
import { PHARMA_ECOS } from '../src/seed/pharma.js';

const torque = ecoDescription(ECOS[0]);
const facts = (adf) => factsFromEco({ summary: '', descriptionAdf: adf });

describe('add equipment to change', () => {
  it('copies the related row with the new tag', () => {
    const r = addEquipmentRows(torque, { tags: ['FL-305'], entity: 'FL-208', parameter: 'torque' });
    expect(r.added).toEqual(['FL-305']);
    const f = facts(r.adf);
    expect(f.map((x) => `${x.entity} ${x.parameter} ${x.from.raw}->${x.to.raw}`)).toEqual([
      'FL-208 torque 12 Nm->14 Nm',
      'FL-305 torque 12 Nm->14 Nm',
    ]);
    expect(f[1].groups).toEqual(f[0].groups);
  });

  it('does not change the original description', () => {
    addEquipmentRows(torque, { tags: ['FL-305'], entity: 'FL-208' });
    expect(facts(torque)).toHaveLength(1);
  });

  it('skips equipment already in the change and rejects non-tags', () => {
    const once = addEquipmentRows(torque, { tags: ['fl 305'], entity: 'FL-208' });
    const twice = addEquipmentRows(once.adf, { tags: ['FL-305', 'FL-208', 'the pump'], entity: 'FL-208' });
    expect(twice.added).toEqual([]);
    expect(twice.already).toEqual(['FL-305', 'FL-208']);
    expect(twice.invalid).toEqual(['the pump']);
  });

  it('copies every row of a two-parameter change unless a parameter is given', () => {
    const adf = ecoDescription(PHARMA_ECOS[1]);
    expect(facts(addEquipmentRows(adf, { tags: ['TP-02'], entity: 'TP-01' }).adf)).toHaveLength(4);
    expect(facts(addEquipmentRows(adf, { tags: ['TP-02'], entity: 'TP-01', parameter: 'force' }).adf)).toHaveLength(3);
  });

  it('explains when there is nothing to copy', () => {
    expect(addEquipmentRows(torque, { tags: ['FL-305'], entity: 'V-999' }).error).toMatch(/No row/);
    expect(addEquipmentRows({ type: 'doc', content: [] }, { tags: ['FL-305'] }).error).toMatch(/no change table/);
  });

  it('normalises tag spelling', () => {
    expect(normaliseTag('fl305')).toBe('FL-305');
    expect(normaliseTag('FL 305')).toBe('FL-305');
    expect(normaliseTag('pump')).toBeNull();
  });
});
