/** The colour tokens a site may set, as `--account-<name>` on :root. The stylesheet defines a default for each. */
declare const ACCOUNT_TOKENS: readonly ["accent", "accent-text", "surface", "text", "text-muted", "border", "danger"];
type AccountToken = (typeof ACCOUNT_TOKENS)[number];
/** Which token feeds which of Clerk's appearance variables. */
declare const VARIABLE_TOKENS: {
    readonly colorPrimary: "accent";
    readonly colorPrimaryForeground: "accent-text";
    readonly colorBackground: "surface";
    readonly colorInput: "surface";
    readonly colorForeground: "text";
    readonly colorInputForeground: "text";
    readonly colorNeutral: "text";
    readonly colorMutedForeground: "text-muted";
    readonly colorBorder: "border";
    readonly colorDanger: "danger";
};
type AccountVariables = {
    [K in keyof typeof VARIABLE_TOKENS]: string;
};
/** Class names the stylesheet styles; Clerk adds them to the sign-in button's avatar. */
declare const ACCOUNT_ELEMENTS: {
    readonly userButtonTrigger: "account-trigger";
    readonly userButtonAvatarBox: "account-avatar";
};
interface AccountAppearance {
    variables: AccountVariables;
    elements: typeof ACCOUNT_ELEMENTS;
}
interface AccountAppearanceOptions {
    /**
     * Reads the value of a custom property, for instance `computedTokenReader()`. With it, a token the page has set
     * reaches Clerk as the concrete colour; a token it has not set stays `var(--account-<name>)`. Without it every
     * value is the `var()` reference, which Clerk resolves in the browser.
     */
    read?: (property: string) => string | undefined;
}
/** Clerk's appearance for the account control: colours from the site's tokens, class names for the control's own pixels. */
declare function accountAppearance(options?: AccountAppearanceOptions): AccountAppearance;
/** A reader over the computed style of an element (the document root by default). Browser only. */
declare function computedTokenReader(element?: Element): (property: string) => string;
interface AppearanceLike {
    variables?: object;
    elements?: object;
}
/** A project's own appearance laid over the account control's: the project's entries win, the rest is kept. */
declare function withAccountAppearance<T extends AppearanceLike>(project?: T, base?: AccountAppearance): T & {
    variables: AccountVariables & Record<string, unknown>;
    elements: Record<string, unknown>;
};

export { ACCOUNT_ELEMENTS as A, ACCOUNT_TOKENS as a, accountAppearance as f, computedTokenReader as g, withAccountAppearance as w };
export type { AccountAppearance as b, AccountAppearanceOptions as c, AccountToken as d, AccountVariables as e };
