/**
 * Figures the planning tools lean on. Each carries its source; anything the
 * research could not verify is deliberately absent rather than guessed.
 * Review the "asOf" notes when tax years roll over.
 */

export interface Cited<T> {
  value: T;
  source: string;
  note?: string;
}

const cite = <T>(value: T, source: string, note?: string): Cited<T> => ({ value, source, ...(note ? { note } : {}) });

export const RESEARCH = {
  /** Safe-withdrawal-rate evidence. All are historical-simulation results, not guarantees. */
  withdrawal: {
    bengen: cite(
      0.04,
      "Bengen (1994), Journal of Financial Planning",
      "4% of the starting pot, then inflation-adjusted, lasted ≥33 years in every historical US case tested (50/50 stocks/bonds).",
    ),
    trinity30y: cite(
      { fifty50: 0.95, seventyFive25: 0.98 },
      "Cooley, Hubbard & Walz (1998), the Trinity Study, Table 3",
      "Share of 41 historical 30-year periods in which a 4% inflation-adjusted withdrawal survived.",
    ),
    ukWorstCase: cite(
      0.0377,
      "Pfau (2010), Journal of Financial Planning",
      "Historical worst-case UK rate over 30 years, with hindsight-optimised allocation and no fees.",
    ),
    morningstar: cite(
      { y2024: 0.037, y2025: 0.039, y2026: 0.041 },
      "Morningstar, The State of Retirement Income (2024–2026)",
      "Base-case starting rate for 30 years at 90% success. It moves with expected returns.",
    ),
  },

  /** Long-run real (after inflation) annualised returns, 1900 onwards. */
  returns: {
    ukEquities: cite(0.054, "UBS Global Investment Returns Yearbook 2025 (1900–2024)"),
    ukBonds: cite(0.014, "UBS Global Investment Returns Yearbook 2025 (1900–2024)"),
    ukBills: cite(0.01, "UBS Global Investment Returns Yearbook 2025 (1900–2024)"),
    worldEquities: cite(0.05, "Credit Suisse Global Investment Returns Yearbook 2023 (1900–2022)"),
    worldEquitiesStdDev: cite(0.174, "Credit Suisse Global Investment Returns Yearbook 2023 (1900–2022)"),
    ukEquitiesStdDev: cite(0.195, "Credit Suisse Global Investment Returns Yearbook 2023 (1900–2022)"),
  },

  /** The "shockingly simple maths": 5% real return, 4% withdrawal, starting from nothing. */
  mmm: cite(
    { realReturn: 0.05, withdrawal: 0.04, years10pct: 51, years50pct: 17 },
    "Mr Money Mustache (2012), The Shockingly Simple Math Behind Early Retirement",
  ),

  /** UK limits for the 2026/27 tax year. */
  uk: {
    isaAllowance: cite(20_000, "gov.uk — Individual Savings Accounts (2026/27)"),
    pensionAnnualAllowance: cite(60_000, "gov.uk — Pension annual allowance (2026/27)", "Can be lower for some people."),
    statePensionWeekly: cite(241.3, "gov.uk — New State Pension (2026/27), full rate"),
    personalSavingsAllowance: cite(1_000, "gov.uk — Starting rate for savings / PSA (basic-rate taxpayer)"),
    fscsLimit: cite(120_000, "FSCS — from 1 December 2025, per person per authorised firm"),
    inflationTarget: cite(0.02, "Bank of England"),
    normalMinimumPensionAge: cite(
      { now: 55, from: "2028-04-06", then: 57 },
      "Finance Act 2022 s.10 / HMRC",
      "Exceptions: ill health and some protected pension ages.",
    ),
    statePensionAgeBorn1990to1995: cite(68, "gov.uk — State Pension age timetable", "Current law; may change after a future review."),
    retirementLivingStandards: cite(
      { minimum: 13_900, moderate: 32_700, comfortable: 45_400 },
      "Pensions UK — Retirement Living Standards 2026, single person",
      "Assumes owning a home outright.",
    ),
  },

  /** Behavioural evidence behind the habit tools. */
  behaviour: {
    saveMoreTomorrow: cite(
      { from: 0.035, to: 0.136, months: 40 },
      "Thaler & Benartzi (2004), Journal of Political Economy",
      "Average saving rate rose from 3.5% to 13.6% when participants committed future pay rises to saving.",
    ),
    autoEnrolment: cite(
      { before: 0.374, after: 0.859 },
      "Madrian & Shea (2001), QJE",
      "401(k) participation at 3–15 months' tenure before vs after automatic enrolment.",
    ),
    implementationIntentions: cite(
      { d: 0.65, tests: 94, participants: 8461 },
      "Gollwitzer & Sheeran (2006), Advances in Experimental Social Psychology",
      "'If X, then I will Y' plans raise goal achievement (medium-to-large effect).",
    ),
    earmarking: cite(
      { partitionedAccounts: 2 },
      "Soman & Cheema (2011), Journal of Marketing Research 48(SPL)",
      "Earmarked money split into separate accounts, with a visual reminder of the goal, was saved at a higher rate in a field study.",
    ),
    emergencyMonths: cite({ min: 3, max: 6 }, "MoneyHelper — Emergency savings: how much is enough?", "Months of essential outgoings."),
  },

  /** Not verified as optimal by research — shown to the user as a rule of thumb only. */
  ruleOfThumb: {
    savingsRate: 0.2,
    note: "The 20% target comes from the 50/30/20 budgeting heuristic (Warren & Tyagi, 2005). It is a popular guide, not an empirically validated optimum.",
  },
} as const;

export const RESEARCH_SOURCES: { label: string; url: string }[] = [
  { label: "Bengen (1994) — withdrawal rates", url: "https://www.financialplanningassociation.org/sites/default/files/2021-04/MAR04%20Determining%20Withdrawal%20Rates%20Using%20Historical%20Data.pdf" },
  { label: "Trinity Study (1998)", url: "https://www.aaii.com/files/pdf/6794_retirement-savings-choosing-a-withdrawal-rate-that-is-sustainable.pdf" },
  { label: "Pfau (2010) — UK withdrawal rates", url: "https://www.financialplanningassociation.org/sites/default/files/2021-10/DEC10%20JFP%20Pfau%20PDF.pdf" },
  { label: "Morningstar — State of Retirement Income", url: "https://www.morningstar.com/business/insights/research/the-state-of-retirement-income" },
  { label: "UBS Global Investment Returns Yearbook 2025", url: "https://www.ubs.com/content/dam/assets/wm/static/cio/documents/giry-2025-summary-public.pdf" },
  { label: "Mr Money Mustache — savings rate maths", url: "https://www.mrmoneymustache.com/2012/01/13/the-shockingly-simple-math-behind-early-retirement/" },
  { label: "Thaler & Benartzi — Save More Tomorrow", url: "https://www.journals.uchicago.edu/doi/abs/10.1086/380085" },
  { label: "Soman & Cheema (2011) — earmarking and partitioning", url: "https://doi.org/10.1509/jmkr.48.SPL.S14" },
  { label: "MoneyHelper — emergency savings", url: "https://www.moneyhelper.org.uk/en/savings/types-of-savings/emergency-savings-how-much-is-enough" },
  { label: "HMRC — normal minimum pension age", url: "https://www.gov.uk/government/publications/increasing-normal-minimum-pension-age/increasing-normal-minimum-pension-age" },
  { label: "gov.uk — State Pension age timetable", url: "https://www.gov.uk/government/publications/state-pension-age-timetable/state-pension-age-timetable" },
];
