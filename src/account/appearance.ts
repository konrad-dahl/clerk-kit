// The account control's colours (contract section 11). A site sets seven custom properties; this file
// maps them onto Clerk's own appearance so Clerk's modal, menu and pages take the same colours.
// Framework-free on purpose: the react part and the next part share it.

/** The colour tokens a site may set, as `--account-<name>` on :root. The stylesheet defines a default for each. */
export const ACCOUNT_TOKENS = ["accent", "accent-text", "surface", "text", "text-muted", "border", "danger"] as const;
export type AccountToken = (typeof ACCOUNT_TOKENS)[number];

/** Which token feeds which of Clerk's appearance variables. */
const VARIABLE_TOKENS = {
  colorPrimary: "accent",
  colorPrimaryForeground: "accent-text",
  colorBackground: "surface",
  colorInput: "surface",
  colorForeground: "text",
  colorInputForeground: "text",
  colorNeutral: "text",
  colorMutedForeground: "text-muted",
  colorBorder: "border",
  colorDanger: "danger",
} as const satisfies Record<string, AccountToken>;

export type AccountVariables = { [K in keyof typeof VARIABLE_TOKENS]: string };

/** Class names the stylesheet styles; Clerk adds them to the sign-in button's avatar. */
export const ACCOUNT_ELEMENTS = {
  userButtonTrigger: "account-trigger",
  userButtonAvatarBox: "account-avatar",
} as const;

export interface AccountAppearance {
  variables: AccountVariables;
  elements: typeof ACCOUNT_ELEMENTS;
}

export interface AccountAppearanceOptions {
  /**
   * Reads the value of a custom property, for instance `computedTokenReader()`. With it, a token the page has set
   * reaches Clerk as the concrete colour; a token it has not set stays `var(--account-<name>)`. Without it every
   * value is the `var()` reference, which Clerk resolves in the browser.
   */
  read?: (property: string) => string | undefined;
}

/** Clerk's appearance for the account control: colours from the site's tokens, class names for the control's own pixels. */
export function accountAppearance(options: AccountAppearanceOptions = {}): AccountAppearance {
  const variables = {} as Record<string, string>;
  for (const [variable, token] of Object.entries(VARIABLE_TOKENS)) {
    const property = `--account-${token}`;
    const value = options.read?.(property)?.trim();
    variables[variable] = value ? value : `var(${property})`;
  }
  return { variables: variables as AccountVariables, elements: ACCOUNT_ELEMENTS };
}

/** A reader over the computed style of an element (the document root by default). Browser only. */
export function computedTokenReader(element: Element = document.documentElement): (property: string) => string {
  const style = getComputedStyle(element);
  return (property) => style.getPropertyValue(property);
}

interface AppearanceLike {
  variables?: object;
  elements?: object;
}

/** A project's own appearance laid over the account control's: the project's entries win, the rest is kept. */
export function withAccountAppearance<T extends AppearanceLike>(
  project?: T,
  base: AccountAppearance = accountAppearance(),
): T & { variables: AccountVariables & Record<string, unknown>; elements: Record<string, unknown> } {
  return {
    ...project,
    variables: { ...base.variables, ...project?.variables },
    elements: { ...base.elements, ...project?.elements },
  } as T & { variables: AccountVariables & Record<string, unknown>; elements: Record<string, unknown> };
}
