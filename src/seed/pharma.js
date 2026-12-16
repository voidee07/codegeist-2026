/**
 * Second demo profile: a pharmaceutical oral-solid-dose plant (granulation,
 * fluid-bed drying, tablet compression).
 *
 * Harder cases than the assembly-line profile:
 *   - °C and kN units, decimal commas
 *   - a change with two parameters on one machine (force + turret speed)
 *   - a validated range that contains the old value (→ review, not stale)
 *   - a change-history page that states old and new values (→ review)
 *   - a lowercase tag in a checklist (→ still recognised)
 *   - the same setpoint on a sister machine (→ related equipment, never stale)
 */
import { doc, heading, paragraph, orderedList, bulletList, table } from '../core/adf.js';

export const PHARMA_SPACE = { key: 'PHARMA', name: 'Tablet Plant SOPs' };

export const PHARMA_PAGES = [
  {
    slug: 'sop-ph-101',
    title: 'SOP-PH-101 Fluid bed drying (FBD-01)',
    adf: doc(
      paragraph('Applies to fluid bed dryer FBD-01 in the granulation suite.'),
      heading(2, 'Drying'),
      orderedList(
        'Check the filter bags and confirm line clearance.',
        'Set FBD-01 inlet air temperature to 60 °C.',
        'Dry until LOD is at most 2,5 %.',
        'Record product temperature every 10 minutes.',
      ),
    ),
  },
  {
    slug: 'bmr-granulation',
    title: 'BMR template Granulation and drying',
    adf: doc(
      paragraph('Batch manufacturing record: critical process parameters.'),
      table(
        ['Step', 'Equipment', 'Parameter', 'Setpoint'],
        ['Granulation', 'GR-01', 'Impeller speed', '200 rpm'],
        ['Drying', 'FBD-01', 'Inlet air temperature', '60 °C'],
        ['Drying', 'FBD-02', 'Inlet air temperature', '60 °C'],
      ),
    ),
  },
  {
    slug: 'pq-fbd-01',
    title: 'Validation summary FBD-01 PQ',
    adf: doc(
      heading(2, 'Results'),
      paragraph('PQ runs on FBD-01 at inlet air temperature 55–60 °C met all acceptance criteria.'),
    ),
  },
  {
    slug: 'history-fbd-01',
    title: 'Change history FBD-01',
    adf: doc(
      bulletList(
        '2024: FBD-01 inlet air temperature raised from 55 °C to 60 °C.',
        'Proposed: FBD-01 inlet air temperature 60 °C to 65 °C for faster drying.',
      ),
    ),
  },
  {
    // Operator card from the US sister site: the old value in °F (60 °C = 140 °F).
    slug: 'card-fbd-01-us',
    title: 'Operator card FBD-01 (US site)',
    adf: doc(
      bulletList('FBD-01 inlet air temperature: 140 °F.', 'Exhaust filter shake every 15 minutes.'),
    ),
  },
  {
    slug: 'sop-ph-210',
    title: 'SOP-PH-210 Tablet compression on TP-01',
    adf: doc(
      heading(2, 'Set-up'),
      orderedList(
        'Fit tooling set T-14 and check punch lengths.',
        'Set TP-01 main compression force to 12 kN.',
        'Set turret speed to 40 rpm.',
        'Set pre-compression force to 2 kN.',
      ),
    ),
  },
  {
    slug: 'press-matrix',
    title: 'Press settings matrix',
    adf: doc(
      table(
        ['Press', 'Product', 'Main force (kN)', 'Turret speed (rpm)'],
        ['TP-01', 'Paracetamol 500', '12', '40'],
        ['TP-02', 'Paracetamol 500', '12', '40'],
        ['TP-02', 'Ibuprofen 400', '15', '35'],
      ),
    ),
  },
  {
    slug: 'line-clearance-tableting',
    title: 'Line clearance checklist tableting',
    adf: doc(
      bulletList(
        'Verify tp-01 tooling set and punch count before start.',
        'Remove all materials of the previous batch.',
      ),
    ),
  },
  {
    slug: 'training-compression',
    title: 'Training: Compression basics',
    adf: doc(
      paragraph('Typical main compression force for a 500 mg tablet is 10–15 kN.'),
      paragraph('Turret speed is usually between 30 and 60 rpm.'),
    ),
  },
];

export const PHARMA_ECOS = [
  {
    slug: 'eco-fbd-temp',
    summary: 'Raise FBD-01 inlet air temperature 60 °C → 65 °C',
    status: 'Approved',
    table: [
      ['Item', 'Parameter', 'From', 'To', 'Area'],
      ['FBD-01', 'Temperature', '60 °C', '65 °C', 'Granulation suite'],
    ],
    reason: 'Reduce drying time after the new binder solution; supported by development batches DB-11 to DB-13.',
  },
  {
    slug: 'eco-tp-01',
    summary: 'TP-01 compression force 12 → 14 kN and turret speed 40 → 35 rpm',
    status: 'Approved',
    table: [
      ['Item', 'Parameter', 'From', 'To', 'Area'],
      ['TP-01', 'Force', '12 kN', '14 kN', 'Tableting'],
      ['TP-01', 'Speed', '40 rpm', '35 rpm', 'Tableting'],
    ],
    reason: 'Capping observed at high turret speed with the new granule lot; hardness out of trend.',
  },
];
