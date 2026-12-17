import { describe, it, expect } from 'vitest';
import { friendlyWhere, documentOrder } from '../src/panel/view.js';

describe('panel locations', () => {
  it('says where the line is in plain words', () => {
    expect(friendlyWhere('Procedure · Step 4')).toBe('Step 4 under “Procedure”');
    expect(friendlyWhere('Step 2')).toBe('Step 2');
    expect(friendlyWhere('Inspection · Bullet 2')).toBe('Bullet point 2 under “Inspection”');
    expect(friendlyWhere('Table 1, row FL-208')).toBe('Table row “FL-208”');
    expect(friendlyWhere('Torque values · Table 2, row FL-305')).toBe('Table row “FL-305” under “Torque values”');
    expect(friendlyWhere('Paragraph')).toBe('Paragraph');
  });

  it('orders lines as they appear on the page', () => {
    const ids = ['9:u12:FL-208:torque', '9:u3:FL-208:torque', '9:u7:FL-208:torque'];
    expect(ids.sort((a, b) => documentOrder(a) - documentOrder(b))).toEqual(['9:u3:FL-208:torque', '9:u7:FL-208:torque', '9:u12:FL-208:torque']);
  });
});
