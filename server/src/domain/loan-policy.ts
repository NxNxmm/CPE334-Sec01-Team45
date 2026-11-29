export interface LoanPolicy {
  defaultDays: number;
  minDays: number;
  maxDays: number;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

const CATEGORY_LOAN_POLICIES = new Map<string, LoanPolicy>([
  ['Measurement', { defaultDays: 3, minDays: 1, maxDays: 5 }],
  ['FPGA', { defaultDays: 5, minDays: 1, maxDays: 7 }],
  ['Microcontrollers', { defaultDays: 7, minDays: 1, maxDays: 14 }],
]);

const FALLBACK_LOAN_POLICY: LoanPolicy = { defaultDays: 7, minDays: 1, maxDays: 14 };

/**
 * Resolves the deterministic borrowing policy for an equipment category (`BR-05` v2).
 */
export function getLoanPolicyForCategory(category: string): LoanPolicy {
  const policy = CATEGORY_LOAN_POLICIES.get(category.trim()) ?? FALLBACK_LOAN_POLICY;
  return { ...policy };
}

/**
 * Validates optional `loanDurationDays` shape and lower bound prior to database lookup.
 * `undefined` and explicit JSON `null` both normalize to `null` (category default).
 */
export function validateLoanDurationInput(loanDurationDays: unknown): number | null {
  if (loanDurationDays === undefined || loanDurationDays === null) {
    return null;
  }
  if (typeof loanDurationDays !== 'number' || !Number.isInteger(loanDurationDays) || loanDurationDays < 1) {
    throw {
      status: 400,
      code: 'INVALID_LOAN_DURATION',
      message: 'Loan duration must be a whole number of at least 1 day.',
    };
  }
  return loanDurationDays;
}

/**
 * Enforces category-specific upper bounds after verifying the target request & item.
 */
export function resolveLoanDurationDays(
  category: string,
  requestedDays: number | null
): { days: number; policy: LoanPolicy } {
  const policy = getLoanPolicyForCategory(category);
  if (requestedDays === null) {
    return { days: policy.defaultDays, policy };
  }
  if (requestedDays > policy.maxDays) {
    throw {
      status: 400,
      code: 'INVALID_LOAN_DURATION',
      message: `Loan duration for ${category} equipment must be a whole number between ${policy.minDays} and ${policy.maxDays} days.`,
    };
  }
  return { days: requestedDays, policy };
}
