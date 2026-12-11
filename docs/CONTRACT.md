# Auth contract

Version 1. Every project that signs people in with Clerk meets this contract, whatever runtime it is written in. The implementations in this repository (`core`, `node`, `next`, `react`, `aspnet`) are tested against the same vectors in `contract/`, so two runtimes that pass them behave the same way.

## Terms

- **Instance**: the Clerk application all projects share. A practice (development) instance and a production instance exist; a project points at one through its keys.
- **Session token**: the short-lived JWT Clerk keeps in the `__session` cookie and returns from `getToken()`.
- **App user**: the project's own user row. The rest of the project's code only ever sees the app user.
- **Store**: the project's adapter over its app users.

## 1. Who is signed in

The browser holds a Clerk session. A request reaches the project's server with the session token in the `__session` cookie (same origin) or in `Authorization: Bearer <token>` (an API on another origin or port). When both are present the Bearer header wins.

## 2. Verifying the token

Every request that needs a user verifies the token on the server before anything else:

1. The algorithm is RS256 and the signature checks against the key set at `<frontend API>/.well-known/jwks.json`. The key set is cached and fetched again when a token names a key id the cache does not hold.
2. `exp` is present and in the future, and `nbf` is in the past, with 5 seconds of clock skew. A token with no `exp` is `malformed`.
3. `iss` equals the instance's Frontend API URL.
4. `azp`, when the token carries it, is one of the project's allowed origins (exact match, scheme included). A token without `azp` passes this step.
5. `sts` is not `pending`.

A failed step makes the request anonymous. The reason is logged as a code and is never returned to the caller.

The allowed origins come from `AUTH_ALLOWED_ORIGINS`, a comma-separated list. In production an empty list stops the process at start. In development an empty list skips the `azp` check.

## 3. Mapping to the app user

The token's `sub` is the Clerk user id.

1. If the store holds an app user with that Clerk id, that is the app user. No call to Clerk is made.
2. Otherwise the server asks Clerk for the user's primary email address and whether it is verified.
   - No primary email: refused (`no-email`).
   - Email not verified: refused (`email-unverified`). An unverified address never links or creates anything.
3. The store looks the verified address up, ignoring case.
   - An app user exists and has no Clerk id: the Clerk id is stored on it (`linked-by-email`). This is how people who had an account before Clerk keep their data.
   - An app user exists and has a different Clerk id: refused (`email-linked-elsewhere`).
   - No app user exists: one is created with the Clerk id, the email, a display name and the project's default role (`created`).
4. Two requests that race through step 3 end with one row. The store enforces uniqueness on the Clerk id and on the email, and the request that loses reads the winner's row.

After step 3 the app owns the row. Later name changes in Clerk do not overwrite it.

## 4. Roles

Roles live in the app's store. Clerk metadata is never read for authorization. A new user gets the project's default role; promotion is the project's own business.

## 5. Sign-in and sign-out

Clerk's components and hosted pages do the signing in, and Clerk does the signing out. The project keeps no session cookie of its own for people who sign in through Clerk. A project with another kind of login, such as an operator's password login, keeps it fully separate and says so in its own README.

## 6. Demo mode

`AUTH_MODE=demo` turns Clerk off for a process: no token check, no request to Clerk, and the identity comes from a demo user the project supplies. It exists for previews and tests. When `NODE_ENV=production` the process refuses to start in demo mode unless `AUTH_DEMO_IN_PRODUCTION=yes` is also set, so one stray variable cannot open a production site. A demo build says on the page that it is a demo.

## 7. When Clerk is unreachable

Verification keeps working for tokens already issued as long as the key set is cached. Linking or creating a user (step 3.2) fails with a 503 and writes nothing. `clerkReachable()` fetches the key set with a short timeout and reports; every project exposes it where its operator can watch it.

## 8. Configuration

The names are the same in every project. A browser bundle adds its own public prefix to the publishable key.

| Variable | Meaning |
|---|---|
| `AUTH_MODE` | `clerk` (default) or `demo` |
| `CLERK_PUBLISHABLE_KEY` | the publishable key; `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` or `VITE_CLERK_PUBLISHABLE_KEY` in a browser bundle |
| `CLERK_SECRET_KEY` | the secret key, server only, never in a browser bundle |
| `AUTH_ALLOWED_ORIGINS` | the allowed `azp` origins |
| `AUTH_DEMO_IN_PRODUCTION` | `yes` allows demo mode when `NODE_ENV=production` |

The Frontend API URL is decoded from the publishable key. Nothing else configures the instance.

## 9. Vectors

`contract/token.vectors.json` holds a key set, a fixed clock and one token per case of section 2, each with the code it must produce: `ok`, `malformed`, `algorithm`, `signature`, `expired`, `not-yet-valid`, `issuer`, `azp` or `pending`.

`contract/mapping.vectors.json` holds the cases of section 3: a store's starting rows, the Clerk user id, the profile Clerk would return and the expected outcome, including whether Clerk was asked at all.

`contract/delete.vectors.json` holds the request of section 10 and one Clerk answer per case, with whether the deletion succeeds.

Every implementation runs all three files in its own test suite. A new rule in this contract arrives together with a new vector.

## 10. Deleting a person

A project that lets a person delete their account deletes the Clerk user as well. Otherwise the person's e-mail address and name stay at Clerk, and a later sign-in with the same address creates a fresh app user.

The call is `DELETE https://api.clerk.com/v1/users/<clerk id>` with the secret key as `Authorization: Bearer`. A 2xx answer and a 404 (the user is gone already) both mean the user no longer exists, so a repeated deletion succeeds. Any other answer, and a Clerk that cannot be reached, fail the call as unavailable; the project reports that to the caller and logs it, and never hides it.

The order is the project's own. Deleting the Clerk user first means a failed deletion of the app data cannot be repeated by the person, whose session is gone. Deleting it last means a failure leaves the Clerk user in place, and the person, still signed in, can repeat the deletion. Demo mode has no Clerk user, and the call does nothing.

## 11. The account control

Every site that signs people in shows the same control in its header: the same shape, the same menu, the same icon. A site changes its colours and nothing else.

- **Signed out**: one button labelled "Sign in" (a prop, so each language sets its own text). It opens Clerk's sign-in modal, which carries the sign-up link, so the header never holds two buttons. The button is 32 px high with an 8 px radius.
- **Signed in**: Clerk's `UserButton`: a round 32 px avatar with a 2 px ring in the accent colour, opening Clerk's own menu (manage account, sign out). The kit adds nothing to the menu.
- **Place**: the right end of the header, after the language switch and the theme toggle, in the top row at every width. It never moves into a menu sheet. Below 480 px it keeps its size and the header wraps beneath it. The visible control is 32 px; its hit area reaches 44 px.
- **Pages**: `/sign-in` and `/sign-up` host Clerk's `SignIn` and `SignUp` for deep links and for projects whose content-security policy or modal setting calls for a page. They take the same appearance.
- **Colours**: a site sets seven custom properties on `:root` and no other style of the control.

  | Token | Feeds |
  |---|---|
  | `--account-accent` | the button's fill, the avatar's ring, Clerk's `colorPrimary` |
  | `--account-accent-text` | text on the accent: the button, Clerk's `colorPrimaryForeground` |
  | `--account-surface` | `colorBackground` and `colorInput` |
  | `--account-text` | `colorForeground`, `colorInputForeground`, `colorNeutral` |
  | `--account-text-muted` | `colorMutedForeground` |
  | `--account-border` | `colorBorder` |
  | `--account-danger` | `colorDanger` |

  `account.css` gives each token a default in `:where(:root)`, which has no specificity, so a site's own `:root` rule wins in any load order. A site picks an accent that holds 4.5:1 with its accent text and 3:1 with the header behind the avatar ring.
- **Fixed**: layout, sizes, radius, the menu, the icons, motion, and the font, which the control inherits from the page.
- **Demo**: a demo build runs without Clerk's provider, so the control takes the project's own demo part as its `demo` prop and mounts none of Clerk's components.

The kit exposes it twice with the same props (`signInLabel`, `afterSignInUrl`, `demo`) and the same stylesheet: `AccountControl` from the react part, and from `@konrad-dahl/clerk-kit/next/account` (a client component in its own entry, so the proxy file never imports it) for Next.js. `accountAppearance()` returns Clerk's appearance for the table above. It lives in the framework-free entry `@konrad-dahl/clerk-kit/account`, because a Next.js server component cannot call a function exported from a client module. The react part's `AppAuthProvider` lays it under the project's own `clerkProps.appearance`, and a Next.js project passes `withAccountAppearance()` to `ClerkProvider`. `computedTokenReader()` makes `accountAppearance` hand Clerk the concrete colours the page has set, for a Clerk build that cannot resolve a `var()` reference. The rendering tests in `test/account.test.tsx` hold the signed-out and signed-in states of both parts, and a test keeps the stylesheet's tokens and the appearance's references in step.

## 12. The language of Clerk's widgets

A site with a Swedish interface passes Clerk's `svSE` localization to the provider, through `withSwedishGaps` from `@konrad-dahl/clerk-kit/localization`. Clerk's Swedish package leaves strings undefined, and Clerk then shows its English text inside a Swedish widget; the kit holds the Swedish for every string a site can reach and fills only the undefined ones, so a string Clerk translates later is never replaced. The parts of Clerk no site shows (billing, API keys, organizations, enterprise sign-in and SSO, wallets, a waitlist, a second phone-code provider, two-step set-up, the consent and device pages) are named in `test/localization.test.ts` and stay English. The application name in a widget's heading comes from the Clerk dashboard and no code changes it. The test holds the rule: with the gaps filled, no string of Clerk's English that is outside that list is missing, and a new release of `@clerk/localizations` that adds one fails the test.
