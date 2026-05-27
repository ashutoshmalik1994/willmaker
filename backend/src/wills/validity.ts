import { WillView } from './will.types';

/**
 * Validity engine (Part 4).
 *
 * Three states are kept strictly apart:
 *
 *   'incomplete' -- the will simply is not finished. Not an error,
 *                   just missing information. Expected for any draft.
 *   'error'      -- a real problem that MUST block completion
 *                   (e.g. shares that do not add to 100%).
 *   'warning'    -- legal advice the user should see but which does
 *                   NOT block completion (e.g. a witness who is also
 *                   a beneficiary).
 *
 * This file is a pure function -- no DB, no Nest -- so it is trivially
 * unit-testable (see validity.spec.ts) and can run identically on the
 * backend gate and, if wanted, the frontend preview.
 */

export type IssueLevel = 'incomplete' | 'error' | 'warning';

export interface ValidityIssue {
  level: IssueLevel;
  field: string;          // which part of the will the issue concerns
  message: string;        // human-readable, shown in the UI
}

export interface ValidityReport {
  issues: ValidityIssue[];
  /** True only when there are zero 'incomplete' and zero 'error' issues. */
  canComplete: boolean;
  /** 0-100, how much of the required information is present. */
  completeness: number;
}

// Exact-decimal comparison: shares are NUMERIC(5,2) in the DB.
const SHARE_TOLERANCE = 0.01;

export function validateWill(will: WillView): ValidityReport {
  const issues: ValidityIssue[] = [];

  // ---- testator ----
  if (!will.testator.fullName)
    issues.push(miss('testator.fullName', "The testator's full name is missing."));
  if (will.testator.age == null)
    issues.push(miss('testator.age', "The testator's age is missing."));
  if (!will.testator.address)
    issues.push(miss('testator.address', "The testator's address is missing."));

  // ---- assets & beneficiaries ----
  if (will.beneficiaries.length === 0)
    issues.push(miss('beneficiaries', 'No beneficiaries have been added yet.'));
  if (will.assets.length === 0)
    issues.push(miss('assets', 'No assets have been added yet.'));

  // ---- shares sum to 100% per asset (Part 4 hard rule) ----
  for (const asset of will.assets) {
    if (asset.shares.length === 0) {
      issues.push(
        miss(`asset.${asset.id}`,
          `"${asset.description}" has not been allocated to anyone yet.`),
      );
      continue;
    }
    const total = asset.shares.reduce((s, sh) => s + Number(sh.percentage), 0);
    if (Math.abs(total - 100) > SHARE_TOLERANCE) {
      issues.push({
        level: 'error',
        field: `asset.${asset.id}`,
        message:
          `Shares for "${asset.description}" add up to ${total}%, not 100%. ` +
          `This must be fixed before the will can be completed.`,
      });
    }
  }

  // ---- executor (exactly one, required) ----
  if (!will.executor)
    issues.push(miss('executor', 'No executor has been named yet.'));

  // ---- guardian (required only if minor children) ----
  if (will.testator.hasMinorKids && !will.guardian) {
    issues.push({
      level: 'error',
      field: 'guardian',
      message:
        'The testator has children under 18, so a guardian must be named.',
    });
  }

  // ---- witnesses (at least two) ----
  if (will.witnesses.length < 2) {
    issues.push(
      miss('witnesses',
        `At least two witnesses are required (${will.witnesses.length} so far).`),
    );
  }

  // ---- signature section ----
  if (!will.signature.date)
    issues.push(miss('signature.date', 'The signing date is missing.'));
  if (!will.signature.place)
    issues.push(miss('signature.place', 'The signing place is missing.'));

  // ---- WARNING: witness is also a beneficiary (does not block) ----
  const beneficiaryNames = new Set(
    will.beneficiaries.map((b) => b.name.trim().toLowerCase()),
  );
  for (const w of will.witnesses) {
    if (beneficiaryNames.has(w.name.trim().toLowerCase())) {
      issues.push({
        level: 'warning',
        field: `witness.${w.id}`,
        message:
          `"${w.name}" is both a witness and a beneficiary. This is allowed, ` +
          `but a witness who does not inherit is strongly preferred.`,
      });
    }
  }

  const blocking = issues.filter(
    (i) => i.level === 'incomplete' || i.level === 'error',
  );

  return {
    issues,
    canComplete: blocking.length === 0,
    completeness: computeCompleteness(will),
  };
}

function miss(field: string, message: string): ValidityIssue {
  return { level: 'incomplete', field, message };
}

/**
 * A simple weighted progress score for the UI bar. It counts the
 * required building blocks; warnings do not affect it.
 */
function computeCompleteness(will: WillView): number {
  const checks: boolean[] = [
    !!will.testator.fullName,
    will.testator.age != null,
    !!will.testator.address,
    will.beneficiaries.length > 0,
    will.assets.length > 0,
    will.assets.length > 0 &&
      will.assets.every((a) => {
        const t = a.shares.reduce((s, sh) => s + Number(sh.percentage), 0);
        return a.shares.length > 0 && Math.abs(t - 100) <= SHARE_TOLERANCE;
      }),
    !!will.executor,
    !will.testator.hasMinorKids || !!will.guardian,
    will.witnesses.length >= 2,
    !!will.signature.date,
    !!will.signature.place,
  ];
  const done = checks.filter(Boolean).length;
  return Math.round((done / checks.length) * 100);
}
