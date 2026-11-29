export interface LoanPolicy {
  defaultDays: number;
  minDays: number;
  maxDays: number;
}

const CATEGORY_POLICIES: Record<string, LoanPolicy> = {
  Measurement: { defaultDays: 3, minDays: 1, maxDays: 5 },
  FPGA: { defaultDays: 5, minDays: 1, maxDays: 7 },
  Microcontrollers: { defaultDays: 7, minDays: 1, maxDays: 14 },
};

const FALLBACK_POLICY: LoanPolicy = { defaultDays: 7, minDays: 1, maxDays: 14 };

/**
 * Fallback lookup when a client fixture omits API-supplied `loanPolicy`.
 */
export function getFallbackLoanPolicy(category: string): LoanPolicy {
  return CATEGORY_POLICIES[category.trim()] ?? FALLBACK_POLICY;
}

export function formatLoanPolicySummary(policy: LoanPolicy): string {
  return `${policy.defaultDays} days default (${policy.minDays}–${policy.maxDays} days max)`;
}

/**
 * Formats estimated due date in Asia/Bangkok (ICT, UTC+7) for checkout previews.
 */
export function formatDueDateBangkok(date: Date): string {
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Bangkok',
  });
}
