import { validateWill } from './validity';
import { WillView } from './will.types';

/** A minimal valid will, used as a baseline that tests mutate. */
function completeWill(): WillView {
  const benA = { id: 'ben-a', name: 'Priya', relationship: 'daughter' };
  const benB = { id: 'ben-b', name: 'Rohan', relationship: 'son' };
  return {
    id: 'w1',
    status: 'draft',
    testator: {
      fullName: 'Anil Sharma',
      age: 58,
      address: 'Pune',
      soundMind: true,
      hasMinorKids: false,
    },
    revocationText: 'I revoke all earlier wills.',
    signature: { date: '2026-05-20', place: 'Pune' },
    beneficiaries: [benA, benB],
    assets: [
      {
        id: 'as-1',
        assetType: 'property',
        description: 'House',
        estValue: 9000000,
        shares: [
          { id: 's1', beneficiaryId: 'ben-a', beneficiaryName: 'Priya', percentage: 60 },
          { id: 's2', beneficiaryId: 'ben-b', beneficiaryName: 'Rohan', percentage: 40 },
        ],
      },
    ],
    executor: { name: 'Suresh', relationship: 'brother' },
    guardian: null,
    witnesses: [
      { id: 'wi-1', name: 'Deepak', address: 'Pune' },
      { id: 'wi-2', name: 'Kavita', address: 'Pune' },
    ],
  };
}

describe('validateWill', () => {
  it('passes a fully complete will', () => {
    const report = validateWill(completeWill());
    expect(report.canComplete).toBe(true);
    expect(report.completeness).toBe(100);
    expect(report.issues).toHaveLength(0);
  });

  it('treats a missing executor as incomplete, not an error', () => {
    const will = completeWill();
    will.executor = null;
    const report = validateWill(will);
    expect(report.canComplete).toBe(false);
    const issue = report.issues.find((i) => i.field === 'executor');
    expect(issue?.level).toBe('incomplete');
  });

  it('flags shares that do not sum to 100 as a blocking error', () => {
    const will = completeWill();
    will.assets[0].shares[1].percentage = 30; // 60 + 30 = 90
    const report = validateWill(will);
    expect(report.canComplete).toBe(false);
    const issue = report.issues.find((i) => i.field === `asset.as-1`);
    expect(issue?.level).toBe('error');
    expect(issue?.message).toContain('90');
  });

  it('requires a guardian only when there are minor children', () => {
    const will = completeWill();
    will.testator.hasMinorKids = true;
    const report = validateWill(will);
    expect(report.canComplete).toBe(false);
    expect(report.issues.find((i) => i.field === 'guardian')?.level).toBe('error');

    will.guardian = { name: 'Meena', relationship: 'aunt' };
    expect(validateWill(will).canComplete).toBe(true);
  });

  it('warns (does not block) when a witness is also a beneficiary', () => {
    const will = completeWill();
    will.witnesses[0].name = 'Priya'; // same as beneficiary
    const report = validateWill(will);
    const warning = report.issues.find((i) => i.level === 'warning');
    expect(warning).toBeDefined();
    // crucially: still completable
    expect(report.canComplete).toBe(true);
  });

  it('needs at least two witnesses', () => {
    const will = completeWill();
    will.witnesses = [will.witnesses[0]];
    const report = validateWill(will);
    expect(report.canComplete).toBe(false);
    expect(report.issues.find((i) => i.field === 'witnesses')?.level).toBe(
      'incomplete',
    );
  });
});
