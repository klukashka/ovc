export const tutorFinanceKey = ['finance', 'tutor'] as const;
export const studentFinanceKey = ['finance', 'student'] as const;
export const balancesKey = [...tutorFinanceKey, 'balances'] as const;
