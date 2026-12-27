/** Pattern that finds `term` literally anywhere in a text. */
export const containsPattern = (term: string) => `%${term.replace(/[\\%_]/g, '\\$&')}%`
