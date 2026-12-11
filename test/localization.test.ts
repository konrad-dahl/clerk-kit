// Clerk's Swedish package leaves strings undefined and Clerk then shows English inside a Swedish widget. These tests hold the
// kit's Swedish for the ones the sites can reach, and fail when a new release of @clerk/localizations adds a string nobody has
// looked at (contract section 12).
import { enUS, svSE } from "@clerk/localizations";
import { describe, expect, it } from "vitest";
import { fillGaps, swedishGaps, withSwedishGaps } from "../src/localization";

type Tree = { [key: string]: string | Tree | undefined };

const flat = (tree: Tree, prefix = "", out: Record<string, string | undefined> = {}) => {
  for (const [key, value] of Object.entries(tree)) {
    if (value !== null && typeof value === "object") flat(value, `${prefix}${key}.`, out);
    else out[`${prefix}${key}`] = value;
  }
  return out;
};

// The parts of Clerk the sites never show: billing, API keys, organizations, enterprise sign-in, SSO, wallets, a waitlist, a
// second phone-code provider, two-step set-up (the instance has none), the consent and device pages. A string that is missing
// here stays English by design; the list below is the whole set of families that may be missing.
const NOT_REACHABLE =
  /^(apiKeys|billing|configureDirectorySync|configureSSO|oauthConsent|oauthDeviceVerification|organizationProfile|organizationSwitcher|taskSetupMfa|searchInput|badge__|formFieldInputPlaceholder__api|footerActionLink__alternativePhoneCodeProvider|userProfile\.(apiKeysPage|billingPage|plansPage)|userProfile\.navbar\.(apiKeys|billing)|userProfile\.start\.web3WalletsSection|userProfile\.emailAddressPage\.enterpriseSSOLink|signIn\.(alternativePhoneCodeProvider|enterpriseConnections|enterpriseSSO|ssoBypass)|signIn\.start\.(alternativePhoneCodeProvider|actionLink__join_waitlist|actionText__join_waitlist)|signUp\.(alternativePhoneCodeProvider|enterpriseConnections|restrictedAccess)|signUp\.start\.alternativePhoneCodeProvider|unstable__errors\.(api_key|insufficient_seats|organization_not_found|sso_bypass|web3))/;

describe("Swedish gaps", () => {
  const english = flat(enUS as Tree);
  const swedish = flat(withSwedishGaps(svSE) as Tree);

  it("leaves no string a Swedish page can show in English", () => {
    const missing = Object.keys(english).filter((key) => typeof english[key] === "string" && swedish[key] == null && !NOT_REACHABLE.test(key));
    expect(missing).toEqual([]);
  });

  it("fills only strings the package lacks, so a later Clerk translation wins", () => {
    const base = flat(svSE as Tree);
    for (const [key, value] of Object.entries(flat(swedishGaps))) {
      expect(base[key], `${key} is translated by Clerk now: remove it from swedishGaps`).toBeUndefined();
      expect(value).toBeTruthy();
    }
  });

  it("changes no string Clerk already translates and does not touch the package's own object", () => {
    const before = JSON.stringify(svSE);
    const merged = flat(withSwedishGaps(svSE) as Tree);
    for (const [key, value] of Object.entries(flat(svSE as Tree))) if (value != null) expect(merged[key]).toBe(value);
    expect(JSON.stringify(svSE)).toBe(before);
  });

  it("keeps every placeholder of the English string", () => {
    for (const [key, value] of Object.entries(flat(swedishGaps))) {
      const holes = (text: string | undefined) => (text?.match(/\{\{[^}]+\}\}/g) ?? []).sort();
      expect(holes(value), `${key} holds the same placeholders as Clerk's English`).toEqual(holes(english[key]));
    }
  });

  it("is the Swedish heading the sign-in card shows", () => {
    expect((withSwedishGaps(svSE) as Tree & { signIn: { start: { titleCombined: string } } }).signIn.start.titleCombined).toBe("Fortsätt till {{applicationName}}");
  });

  it("fillGaps fills a missing branch, keeps a present value and adds nothing else", () => {
    const out = fillGaps({ a: { b: "kept" } } as Tree, { a: { b: "ignored", c: "added" }, d: { e: "new" } });
    expect(out).toEqual({ a: { b: "kept", c: "added" }, d: { e: "new" } });
  });
});
