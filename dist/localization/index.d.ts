type LocalizationTree = {
    [key: string]: string | LocalizationTree | undefined;
};
/** The Swedish for the strings `svSE` lacks (contract section 12). Placeholders such as {{applicationName}} stay as Clerk writes them. */
declare const swedishGaps: LocalizationTree;
/** `base` with every undefined string filled from `gaps`. A string `base` already holds is never replaced, and `base` is not changed. */
declare function fillGaps<T extends object>(base: T, gaps: LocalizationTree): T;
/**
 * Clerk's Swedish package with its English holes filled: `clerkProps={{ localization: withSwedishGaps(svSE) }}` in the React part,
 * `<ClerkProvider localization={withSwedishGaps(svSE)}>` in Next.js.
 */
declare function withSwedishGaps<T extends object>(svSE: T): T;

export { fillGaps, swedishGaps, withSwedishGaps };
export type { LocalizationTree };
