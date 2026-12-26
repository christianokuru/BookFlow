/** Address awaiting verification. Kept in memory so it never appears in a URL or log. */
export const usePendingEmail = () => useState<string>('pending-email', () => '')
