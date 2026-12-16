/**
 * Industry cases: how plants in different sectors actually write their
 * documents. Each case is a change plus lines a real SOP, card, table or
 * log might contain, and the bucket an engineer would expect.
 *
 *   stale   the line states the old value for this equipment: must update
 *   review  probably affected, a person should look
 *   none    not affected (different equipment, different quantity, history).
 *           "mention" (tag named, nothing to change) also counts as none.
 */
import { describe, it, expect } from 'vitest';
import { doc, paragraph, heading, table } from '../src/core/adf.js';
import { factsFromEco } from '../src/core/facts.js';
import { analyzePage } from '../src/core/staleness.js';

const change = (...rows) =>
  factsFromEco({
    summary: 'Change',
    descriptionAdf: doc(table(['Equipment', 'Parameter', 'From', 'To'], ...rows)),
  });

/** Bucket of the worst finding on a one-unit page (or 'none'). */
const bucket = (facts, adf, title = 'Plant document') => {
  const found = analyzePage({ id: 'p', title, adf }, facts).findings[0]?.bucket ?? 'none';
  return found === 'mention' ? 'none' : found;
};
const line = (facts, text) => bucket(facts, doc(paragraph(text)));

describe('oil and gas: relief valve set pressure PSV-1001 10 → 11 bar', () => {
  const facts = change(['PSV-1001', 'set pressure', '10 bar', '11 bar']);

  it('finds the procedure step, the US data sheet in psi, and squashed tags', () => {
    expect(line(facts, 'Verify PSV-1001 set pressure is 10 bar before start-up.')).toBe('stale');
    expect(line(facts, 'PSV-1001 set pressure: 145 psi')).toBe('stale');
    expect(line(facts, 'Check PSV1001 lifts at 10 bar.')).toBe('review'); // no parameter word: a person confirms
  });

  it('ignores other valves and other quantities on the same valve', () => {
    expect(line(facts, 'PSV-1002 set pressure is 10 bar.')).toBe('none');
    expect(line(facts, 'PSV-1001 inlet is a 10 inch flange.')).toBe('none');
  });

  it('handles five-digit ISA tags', () => {
    const isa = change(['PIC-10101', 'pressure', '10 bar', '11 bar']);
    expect(line(isa, 'Set PIC-10101 pressure to 10 bar.')).toBe('stale');
  });
});

describe('food and beverage: pasteuriser HTST-1 hold temperature 72 → 75 °C', () => {
  const facts = change(['HTST-1', 'temperature', '72 °C', '75 °C']);

  it('finds Celsius and Fahrenheit statements', () => {
    expect(line(facts, 'HTST-1 hold temperature: 72 °C for 15 s.')).toBe('stale');
    expect(line(facts, 'HTST-1 hold temperature 161.6 °F')).toBe('stale');
    expect(line(facts, 'HTST-1 temp 72C')).toBe('stale');
  });

  it('flags a step under a heading that names the equipment for review', () => {
    // Weaker evidence than naming the tag in the step itself: a person confirms.
    const adf = doc(heading(2, 'HTST-1 pasteuriser'), paragraph('Hold temperature must be 72 °C.'));
    expect(bucket(facts, adf)).toBe('review');
  });

  it('a line already at the new value is up to date', () => {
    expect(line(facts, 'HTST-1 hold temperature: 75 °C for 15 s.')).toBe('up-to-date');
  });
});

describe('aerospace: fastener torque in inch-pounds, FT-12 12 → 14 Nm', () => {
  const facts = change(['FT-12', 'torque', '12 Nm', '14 Nm']);

  it('converts to in-lb as written on US task cards', () => {
    expect(line(facts, 'Torque FT-12 fasteners to 106 in-lb.')).toBe('stale');
    expect(line(facts, 'Torque FT-12 fasteners to 106 in·lb.')).toBe('stale');
  });

  it('treats a tolerance as the old nominal value', () => {
    expect(line(facts, 'Torque FT-12 to 12 ± 0.5 Nm.')).toBe('stale');
  });

  it('flags a range that contains the old value for review', () => {
    expect(line(facts, 'Torque FT-12 between 11 and 13 Nm.')).toBe('review');
  });
});

describe('chemical: instrument list with a separate unit column, FCV-301 12 → 14 l/min', () => {
  const facts = change(['FCV-301', 'flow', '12 l/min', '14 l/min']);

  it('finds the row when the unit sits in its own column', () => {
    const adf = doc(table(['Tag', 'Service', 'Flow setpoint', 'Unit'], ['FCV-301', 'Coolant', '12', 'l/min'], ['FCV-302', 'Coolant', '12', 'l/min']));
    const result = analyzePage({ id: 'p', title: 'Instrument list', adf }, facts);
    expect(result.findings[0]?.bucket).toBe('stale');
    expect(result.findings[0]?.text).toContain('FCV-301');
    expect(result.siblings.map((s) => s.tag)).toEqual(['FCV-302']);
  });

  it('understands lpm', () => {
    expect(line(facts, 'FCV-301 flow rate 12 lpm.')).toBe('stale');
  });
});

describe('automotive: weld gun WG-12 current 9.5 kA → 10 kA', () => {
  const facts = change(['WG-12', 'current', '9.5 kA', '10 kA']);

  it('works for a unit with no conversion', () => {
    expect(line(facts, 'Set WG-12 weld current to 9.5 kA.')).toBe('stale');
    expect(line(facts, 'Set WG-12 weld current to 9,5 kA.')).toBe('stale'); // European decimal comma
  });

  it('does not match 9.5 inside a longer number', () => {
    expect(line(facts, 'Set WG-12 weld current to 19.5 kA.')).toBe('none');
  });
});

describe('pharma: autoclave AC-02 hold time 15 → 20 min', () => {
  const facts = change(['AC-02', 'hold time', '15 min', '20 min']);

  it('finds the hold time even with other numbers in the step', () => {
    expect(line(facts, 'Sterilise in AC-02 at 121 °C with a hold time of 15 min.')).toBe('stale');
  });

  it('does not mistake the temperature for the time', () => {
    const temp = change(['AC-02', 'temperature', '121 °C', '123 °C']);
    expect(line(temp, 'AC-02 hold time 15 min.')).toBe('none');
  });
});

describe('records that mention the old value without being wrong', () => {
  const facts = change(['FL-208', 'torque', '12 Nm', '14 Nm']);

  it('a change log line that already gives the new value is not stale', () => {
    expect(line(facts, 'Rev C: FL-208 torque changed from 12 Nm to 14 Nm.')).toBe('up-to-date');
  });

  it('old and new side by side without a change verb still gets a human look', () => {
    expect(line(facts, 'FL-208 torque: was 12 Nm, now 14 Nm')).toBe('review');
    expect(line(facts, 'FL-208 torque changed from 10 Nm to 12 Nm in 2019.')).toBe('review');
  });

  it('a bolt size that happens to contain the number is not torque', () => {
    expect(line(facts, 'FL-208 uses M12 bolts.')).toBe('none');
  });

  it('a date is not a value', () => {
    expect(line(facts, 'FL-208 inspected on 12 Nov.')).toBe('none');
  });
});
