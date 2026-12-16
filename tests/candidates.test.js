import { describe, it, expect } from 'vitest';
import { candidateQueries } from '../src/core/candidates.js';
import { factsFromEco } from '../src/core/facts.js';
import { ecoDescription, ECOS } from '../src/seed/plant.js';

const facts = factsFromEco({ summary: ECOS[0].summary, descriptionAdf: ecoDescription(ECOS[0]) });

describe('candidate queries', () => {
  it('searches the tag in hyphenated and squashed form across the site', () => {
    const [tagQuery] = candidateQueries(facts);
    expect(tagQuery).toBe('type = page AND (text ~ "\\"FL-208\\"" OR text ~ "FL208")');
  });

  it('adds a group query limited to the plant spaces', () => {
    const queries = candidateQueries(facts, { spaceKeys: ['PLANT', 'PHARMA'] });
    const group = queries.find((q) => q.includes('Line 2'));
    expect(group).toContain('text ~ "12"');
    expect(group).toContain('text ~ "torque"');
    expect(group).toContain('space in ("PLANT","PHARMA")');
  });

  it('strips quotes so input cannot break out of the CQL string', () => {
    const [q] = candidateQueries([{ entity: 'X-1" OR space = "HR', parameter: 'torque', from: { number: 1 }, groups: [] }]);
    expect(q).not.toMatch(/OR space = "HR/);
  });

  it('dedupes identical queries for multi-row changes on one machine', () => {
    const two = [...facts, { ...facts[0], parameter: facts[0].parameter }];
    expect(candidateQueries(two).length).toBe(candidateQueries(facts).length);
  });
});
