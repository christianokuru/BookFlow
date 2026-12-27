// Free of imports: scripts/set-plan.ts runs it without a build.

/** What a year costs, in months. The rest of the year is free. */
export const YEAR_PAID_MONTHS = 10
export const YEAR_FREE_MONTHS = 12 - YEAR_PAID_MONTHS

/** The price of a plan for some months, with the yearly discount for every full year. */
export const planPrice = (monthlyMinor: number, months: number) =>
  monthlyMinor * (Math.floor(months / 12) * YEAR_PAID_MONTHS + months % 12)
