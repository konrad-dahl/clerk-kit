# clerk-kit

One way to sign in with Clerk across my projects: the same session check, the same link between a Clerk user and the app's own user row, the same sign-out and demo mode in every runtime. A project adopts it by writing its user store and nothing else; the rest of its code only ever sees its own user.

The behaviour is written down once in [docs/CONTRACT.md](docs/CONTRACT.md). Every implementation here is tested against the same vectors in `contract/`, so two runtimes that pass them behave the same way.

## What is in it

| Part | For | State |
|---|---|---|
| `@konrad-dahl/clerk-kit/core` | any TypeScript runtime: token verification (RS256 against the instance key set, issuer, `azp`, expiry), configuration, the mapping from a Clerk user to an app user, the reachability check | ready |
| `@konrad-dahl/clerk-kit/next` | Next.js 15.2 or newer with `@clerk/nextjs` 7: `createClerkAuth`, the proxy (alone, or wrapped around your own middleware), `validateAuthConfig` for `instrumentation.ts`, the health check | ready |
| `@konrad-dahl/clerk-kit/react` | a Vite or React front end with `@clerk/react` 6: `AppAuthProvider`, `useAppAuth` for the signed-in app user, a fetch that carries the session token | ready |
| `@konrad-dahl/clerk-kit/node` | a plain Node API with no framework: `createNodeAuth` turns a request's headers into your app user, with the deletion of the Clerk user and the health check; see "Use it in a plain Node API" | ready |
| `@konrad-dahl/clerk-kit/localization` | `withSwedishGaps`: Clerk's Swedish package with the strings it leaves in English filled in; see "Language of Clerk's widgets" | ready |
| `@konrad-dahl/clerk-kit/next/account`, `@konrad-dahl/clerk-kit/account` and `account.css` | the account control for Next.js (a client component), the framework-free appearance helpers, and the stylesheet both parts share; see below | ready |
| `aspnet/` | an ASP.NET Core 10 API: bearer validation against the instance key set, the same mapping, a health route; a project references its csproj (a git submodule pinned to a tag); see [aspnet/README.md](aspnet/README.md) | ready |

## Use it in a Next.js project

```bash
pnpm add git+ssh://git@github.com/konrad-dahl/clerk-kit.git#v0.10.0
```

Write the store over your user table, then create the auth object once:

```ts
// src/lib/auth.ts
import { createClerkAuth, type AppUserStore } from "@konrad-dahl/clerk-kit/next";

const store: AppUserStore<User> = {
  findByClerkId: (clerkId) => db.user.findUnique({ where: { clerkId } }),
  findByEmail: (email) => db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } }),
  clerkIdOf: (user) => user.clerkId,
  linkClerkId: (user, clerkId) => db.user.update({ where: { id: user.id }, data: { clerkId } }),
  create: ({ clerkId, email, name }) => db.user.create({ data: { clerkId, email, name } }),
};

export const appAuth = createClerkAuth<User>({ store });
```

```ts
// src/proxy.ts (middleware.ts before Next 16)
import { createClerkProxy } from "@konrad-dahl/clerk-kit/next";
export default createClerkProxy().middleware;
```

`createClerkProxy` needs no store, so the proxy file never imports your database. That matters with Next 15, where the middleware runs on the Edge runtime. A project with its own middleware (an i18n proxy, a role gate) wraps it: `export default createClerkProxy().withMiddleware(async (request) => { ... })`. The handler runs after Clerk has read the session, and the matcher must include the API routes that call `getAppUser`.

```ts
// src/instrumentation.ts: a production process with a missing secret stops at start
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { validateAuthConfig } = await import("@konrad-dahl/clerk-kit/next");
    validateAuthConfig();
  }
}
```

In a route or a page, `await appAuth.getAppUser()` returns your user or `null`, and `requireAppUser()` throws `AuthError("unauthenticated")`. `appAuth.health()` reports whether Clerk's key set is reachable from the process; expose it where you watch your services.

`deleteClerkUser(clerkId, { secretKey })` (exported from `core` and `next`) deletes the Clerk user when a person deletes their account: success when the user is gone, `AuthError("unavailable")` otherwise (contract section 10). Call it where your account deletion runs, after the app's own data is removed, and report a failure to the caller.

A person who already has an account, and signs in with Clerk for the first time with the same verified email address, keeps that account: the store's `linkClerkId` stores the Clerk id on the existing row. An unverified address never links or creates anything.

## Use it in a plain Node API

For a server with no framework (`node:http`, Express, Fastify): the same behaviour `createClerkAuth` gives a Next.js project, from the request's headers.

```ts
import { createNodeAuth, AuthError } from "@konrad-dahl/clerk-kit/node";

const auth = createNodeAuth<User>({ store, demo }); // reads the configuration now: a missing key stops the process at start

// per request: Node's req.headers, or a Fetch Headers
const user = await auth.authenticate(req.headers);   // your user, or null for an anonymous or refused request
// AuthError("unavailable") means Clerk is out of reach: answer 503 and never 401, or a person is signed out by an outage

await auth.deleteIdentity(user.clerkId);              // after your own data is removed (contract section 10)
await auth.health();                                  // { ok, ms, mode }: expose it where you watch your services
```

`store` is the same `AppUserStore` as in the Next.js part, over your user table. The token comes from `Authorization: Bearer` or the `__session` cookie, Bearer first (contract section 1); `bearerToken`, `cookieValue` and `toHeaders` are exported for a route that needs them. `demo` is the project's demo login (contract section 6): it receives the request's headers as a Fetch `Headers` and answers one of its demo users, and `AUTH_MODE=demo` never calls Clerk. `log(event, data)` receives a code and no token or personal data when a sign-in is refused. `fetch`, `keys` and `now` replace the network, the key set and the clock in tests.

## Use it in a React front end

```tsx
// main.tsx
import { AppAuthProvider } from "@konrad-dahl/clerk-kit/react";

<AppAuthProvider
  publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
  mode={import.meta.env.VITE_AUTH_MODE}
  meUrl="/api/users/me"
>
  <App />
</AppAuthProvider>
```

`clerkProps` is handed to Clerk's own provider unchanged, so a project can set what the kit does not own, for instance the language of Clerk's widgets (next section). The publishable key is the one prop it never carries. Demo mode ignores it.

`useAppAuth<User>()` returns `{ status, user, authFetch, refresh, signOut, isDemo }`. `user` is whatever your `meUrl` route answers with, so the rest of the app only ever sees its own user. `authFetch` is a `fetch` that sends the session token as a Bearer header; use it for every call to your API. `SignIn`, `SignUp`, `SignInButton` and `UserButton` are Clerk's own components, re-exported.

## Language of Clerk's widgets

Clerk's widgets read English unless the provider gets a localization. A Swedish-facing site passes `svSE` from `@clerk/localizations` through `withSwedishGaps`, because the package leaves some strings undefined and Clerk then shows English in the middle of a Swedish page (the sign-in card's heading "Continue to ...", the bot check, a few errors, the account menu's labels). The kit holds the Swedish for the ones a site can reach and fills only the undefined strings, so a string Clerk translates later wins.

```tsx
import { svSE } from "@clerk/localizations";
import { withSwedishGaps } from "@konrad-dahl/clerk-kit/localization";

<AppAuthProvider clerkProps={{ localization: lang === "sv" ? withSwedishGaps(svSE) : undefined }} ...>
// Next.js: <ClerkProvider localization={lang === "sv" ? withSwedishGaps(svSE) : undefined}>
```

The kit does not depend on `@clerk/localizations`; the site passes its own copy in. `test/localization.test.ts` fails when a release of that package adds a string no one has looked at.

## The account control

One button signed out, Clerk's avatar menu signed in, the same in every site's header (contract section 11). Import the stylesheet once and set the colour tokens on `:root`; layout, sizes, menu and icons stay fixed.

```css
@import "@konrad-dahl/clerk-kit/account.css";
:root {
  --account-accent: #e69f0c;       /* button fill, avatar ring */
  --account-accent-text: #201c16;  /* text on the accent */
  --account-surface: #242321;      /* Clerk's panels and inputs */
  --account-text: #ede7dc;
  --account-text-muted: #b3aa9b;
  --account-border: #3b3935;
  --account-danger: #ff8f84;
}
```

In a React front end, `AppAuthProvider` already passes the matching appearance to Clerk, so the header needs only the control: `<AccountControl signInLabel="Logga in" />` from `@konrad-dahl/clerk-kit/react`. In Next.js, give `ClerkProvider` the appearance and render the client component:

```tsx
import { ClerkProvider } from "@clerk/nextjs";
import { withAccountAppearance } from "@konrad-dahl/clerk-kit/account";   // callable in a server component
import { AccountControl } from "@konrad-dahl/clerk-kit/next/account";       // a client component

<ClerkProvider appearance={withAccountAppearance(myAppearance)}>...</ClerkProvider>
// in the header
<AccountControl signInLabel="Logga in" demo={isDemoAuth ? <DemoUserSwitcher /> : undefined} />
```

`prototype/account-control.html` renders the control in two site themes without Clerk, for review at phone and desktop width.

## Configuration

The names are the same in every project.

| Variable | Meaning |
|---|---|
| `AUTH_MODE` | `clerk` (default) or `demo` |
| `CLERK_PUBLISHABLE_KEY` | the publishable key; `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` or `VITE_CLERK_PUBLISHABLE_KEY` in a browser bundle |
| `CLERK_SECRET_KEY` | the secret key, server only |
| `AUTH_ALLOWED_ORIGINS` | comma-separated origins a session token may name in `azp`; required in production |
| `AUTH_DEMO_IN_PRODUCTION` | `yes` lets a production process run in demo mode |

`AUTH_MODE=demo` turns Clerk off for a process and takes the user from a demo identity you supply. It exists for previews and tests.

## Develop

```bash
npm install
npm test            # unit tests and the shared vectors
npm run typecheck
npm run build       # writes dist/, which is committed so a tag installs without a build step
```

A new rule goes into `docs/CONTRACT.md` together with a new vector. Releases are tags (`v0.10.0`); a project pins the tag it uses.
