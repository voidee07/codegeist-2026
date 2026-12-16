/**
 * Demo plant content: a small, realistic set of SOPs and work instructions
 * for "Line 2" of a fictional process plant, plus two engineering changes.
 *
 * Every page is chosen to exercise one outcome of the engine, including the
 * traps that must NOT be flagged (same value on other equipment, generic
 * training text, unrelated SOPs). The same data is used by unit tests and by
 * the "Load demo plant" action, so what judges see is what we test.
 */
import { doc, heading, paragraph, orderedList, bulletList, table } from '../core/adf.js';

export const PLANT_SPACE = { key: 'PLANT', name: 'Plant SOPs' };
export const ECO_PROJECT = { key: 'ECO', name: 'Engineering Changes' };

export const PAGES = [
  {
    slug: 'sop-017',
    title: 'SOP-017 Flange assembly (FL-208)',
    expect: 'stale',
    adf: doc(
      paragraph('Scope: assembly of flange FL-208 on the Line 2 cooling header.'),
      heading(2, 'Procedure'),
      orderedList(
        'Isolate the line and confirm zero pressure on gauge PG-12.',
        'Clean flange faces and fit a new gasket (kit GK-208).',
        'Insert M8 bolts finger-tight.',
        'Torque FL-208 M8 bolts to 12 Nm in a star pattern.',
        'Verify with torque wrench TW-3 and record the value on the job card.',
      ),
    ),
  },
  {
    slug: 'wi-line2-assembly',
    title: 'WI-Line2 Assembly torque table',
    expect: 'stale',
    adf: doc(
      paragraph('Torque values for all bolted joints on Line 2.'),
      table(
        ['Item', 'Bolt', 'Torque (Nm)', 'Tool'],
        ['FL-208', 'M8', '12', 'TW-3'],
        ['FL-208A', 'M8', '12', 'TW-3'],
        ['FL-305', 'M8', '12', 'TW-3'],
        ['FL-410', 'M10', '25', 'TW-4'],
      ),
    ),
  },
  {
    slug: 'sop-022',
    title: 'SOP-022 Line 2 flange inspection',
    expect: 'review',
    adf: doc(
      heading(2, 'Inspection'),
      bulletList(
        'Check all Line 2 flanges for gasket weeping weekly.',
        'All Line 2 flanges: torque to 12 Nm after any gasket change.',
      ),
    ),
  },
  {
    slug: 'pm-checklist-line2',
    title: 'PM checklist Line 2',
    expect: 'mention',
    adf: doc(
      heading(2, 'Spare parts'),
      bulletList('FL-208 gasket kit GK-208 (qty 2)', 'P-101 mechanical seal kit (qty 1)'),
      heading(2, 'Monthly checks'),
      bulletList('Inspect P-101 coupling guard.', 'Grease V-201 actuator.'),
    ),
  },
  {
    slug: 'sop-031',
    title: 'SOP-031 Cooling loop valve line-up',
    expect: 'stale-for-valve-change',
    adf: doc(
      paragraph('Valve positions for normal operation of the Line 2 cooling loop.'),
      table(
        ['Valve', 'Service', 'Opening (%)'],
        ['V-201', 'Cooling water supply', '40'],
        ['V-203', 'Cooling water return', '40'],
        ['V-204', 'Bypass', '40'],
        ['V-207', 'Drain', '0'],
      ),
    ),
  },
  {
    slug: 'sop-009',
    title: 'SOP-009 Pump P-101 start-up',
    expect: 'none',
    adf: doc(
      orderedList(
        'Open suction valve V-110 fully.',
        'Prime the pump and vent the casing.',
        'Start P-101 and check discharge pressure reaches 3.5 bar.',
      ),
    ),
  },
  {
    slug: 'equipment-register-line2',
    title: 'Equipment register Line 2',
    expect: 'mention',
    adf: doc(
      table(
        ['Tag', 'Also known as', 'Type', 'System'],
        ['FL-208', 'Flange 208', 'Flange DN50', 'Cooling header'],
        ['FL-305', 'Flange 305', 'Flange DN50', 'Cooling header'],
        ['V-201', 'Cooling supply valve', 'Control valve', 'Cooling loop'],
        ['V-203', '-', 'Control valve', 'Cooling loop'],
        ['V-204', '-', 'Control valve', 'Cooling loop'],
        ['P-101', 'Feed pump', 'Centrifugal pump', 'Feed'],
      ),
    ),
  },
  {
    // Floor name instead of the tag: found through the register alias.
    slug: 'handover-line2',
    title: 'Shift handover notes Line 2',
    expect: 'stale',
    adf: doc(
      bulletList(
        'Flange 208 bolts: torque to 12 Nm, star pattern, then re-check after 10 minutes.',
        'Feed pump running normally.',
      ),
    ),
  },
  {
    // US tooling card: the old value in ft·lb (12 Nm ≈ 8.85 ft·lb).
    slug: 'tool-card-fl208',
    title: 'Torque wrench card FL-208 (US tooling)',
    expect: 'stale',
    adf: doc(
      paragraph('Torque wrench TW-9 is calibrated in ft-lb.'),
      orderedList('Set TW-9 to 8.85 ft-lb.', 'Torque FL-208 bolts to 8.85 ft-lb in a star pattern.'),
    ),
  },
  {
    slug: 'training-torque',
    title: 'Training: Torque basics',
    expect: 'none',
    adf: doc(
      paragraph('Most M8 bolted joints in our plants are torqued between 10 and 25 Nm.'),
      paragraph('Example: a joint specified at 12 Nm must never be over-torqued.'),
    ),
  },
];

/** Change table rows as they appear in the ECO description. */
export const ECOS = [
  {
    slug: 'eco-torque',
    summary: 'Increase FL-208 flange bolt torque 12 → 14 Nm (Line 2)',
    status: 'Approved',
    table: [
      ['Item', 'Parameter', 'From', 'To', 'Line'],
      ['FL-208', 'Torque', '12 Nm', '14 Nm', 'Line 2'],
    ],
    reason: 'Gasket weeping after thermal cycling; supplier recommends 14 Nm for the new graphite gasket.',
  },
  {
    slug: 'eco-valve',
    summary: 'Change V-201 cooling supply opening 40% → 55%',
    status: 'Draft',
    table: [
      ['Item', 'Parameter', 'From', 'To', 'Line'],
      ['V-201', 'Opening', '40%', '55%', 'Line 2'],
    ],
    reason: 'Higher summer cooling load on Line 2 heat exchanger.',
  },
];

/** ECO description in ADF, built from the change table. */
export function ecoDescription(eco) {
  return doc(
    heading(3, 'Change'),
    table(...eco.table),
    heading(3, 'Reason'),
    paragraph(eco.reason),
  );
}
