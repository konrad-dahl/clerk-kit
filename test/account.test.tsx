import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_ELEMENTS, ACCOUNT_TOKENS, accountAppearance, withAccountAppearance } from "../src/account/appearance.js";

// Clerk's components need a live Clerk, so the tests stand in simple ones that record how the kit uses them.
const clerk = vi.hoisted(() => ({ signedIn: false, providerProps: undefined as Record<string, unknown> | undefined }));

async function clerkDouble() {
  const { createElement: h } = await import("react");
  return {
    ClerkProvider: (props: { children?: ReactNode } & Record<string, unknown>) => {
      clerk.providerProps = props;
      return props.children;
    },
    useAuth: () => ({ isLoaded: true, isSignedIn: clerk.signedIn, getToken: async () => null, signOut: async () => {} }),
    Show: ({ when, children }: { when: "signed-in" | "signed-out"; children?: ReactNode }) =>
      (when === "signed-in") === clerk.signedIn ? children : null,
    SignInButton: ({ children, mode, forceRedirectUrl }: { children?: ReactNode; mode?: string; forceRedirectUrl?: string }) =>
      h("span", { "data-signin": mode, "data-redirect": forceRedirectUrl }, children),
    UserButton: () => h("span", { "data-user-button": "" }),
    SignIn: () => null,
    SignUp: () => null,
  };
}

vi.mock("@clerk/react", clerkDouble);
vi.mock("@clerk/nextjs", clerkDouble);

const { AccountControl: ReactControl, AppAuthProvider } = await import("../src/react/index.js");
const { AccountControl: NextControl } = await import("../src/next/account.js");

const css = readFileSync(new URL("../src/account/account.css", import.meta.url), "utf8");

beforeEach(() => {
  clerk.signedIn = false;
  clerk.providerProps = undefined;
});

describe.each([
  ["react part", ReactControl],
  ["next part", NextControl],
])("the account control in the %s", (_name, Control) => {
  it("signed out shows one button that opens Clerk's modal", () => {
    const html = renderToStaticMarkup(createElement(Control, { signInLabel: "Logga in", afterSignInUrl: "/servers" }));
    expect(html).toContain('class="account-control"');
    expect(html).toContain('<button type="button" class="account-button">Logga in</button>');
    expect(html).toContain('data-signin="modal"');
    expect(html).toContain('data-redirect="/servers"');
    expect(html).not.toContain("data-user-button");
  });

  it("signed out says Sign in unless the site names its own label", () => {
    expect(renderToStaticMarkup(createElement(Control))).toContain(">Sign in</button>");
  });

  it("signed in shows Clerk's avatar menu and no sign-in button", () => {
    clerk.signedIn = true;
    const html = renderToStaticMarkup(createElement(Control));
    expect(html).toContain("data-user-button");
    expect(html).not.toContain("account-button");
    expect(html).not.toContain("data-signin");
  });

  it("shows the project's demo part and none of Clerk's when demo is given", () => {
    const html = renderToStaticMarkup(createElement(Control, { demo: createElement("em", null, "demo user") }));
    expect(html).toBe('<span class="account-control"><em>demo user</em></span>');
  });
});

describe("the entries", () => {
  it("keeps functions out of the client entry, which a server component cannot call", async () => {
    expect(Object.keys(await import("../src/next/account.js"))).toEqual(["AccountControl"]);
    const framework = await import("../src/account/index.js");
    expect(Object.keys(framework)).toEqual(expect.arrayContaining(["accountAppearance", "withAccountAppearance", "computedTokenReader", "ACCOUNT_TOKENS", "ACCOUNT_ELEMENTS"]));
  });
});

describe("the appearance handed to Clerk", () => {
  it("takes every colour from a token and names the two elements the stylesheet styles", () => {
    const { variables, elements } = accountAppearance();
    expect(variables.colorPrimary).toBe("var(--account-accent)");
    expect(variables.colorPrimaryForeground).toBe("var(--account-accent-text)");
    expect(variables.colorBackground).toBe("var(--account-surface)");
    expect(variables.colorForeground).toBe("var(--account-text)");
    expect(variables.colorMutedForeground).toBe("var(--account-text-muted)");
    expect(variables.colorBorder).toBe("var(--account-border)");
    expect(variables.colorDanger).toBe("var(--account-danger)");
    expect(elements).toEqual(ACCOUNT_ELEMENTS);
  });

  it("with a reader, a token the page set becomes its concrete colour and an unset one stays a reference", () => {
    const set: Record<string, string> = { "--account-accent": " #e69f0c ", "--account-text": "#ede7dc" };
    const { variables } = accountAppearance({ read: (property) => set[property] ?? "" });
    expect(variables.colorPrimary).toBe("#e69f0c");
    expect(variables.colorNeutral).toBe("#ede7dc");
    expect(variables.colorDanger).toBe("var(--account-danger)");
  });

  it("lays a project's own appearance over it: the project's entries win and the rest is kept", () => {
    const merged = withAccountAppearance({ variables: { colorPrimary: "hotpink", fontSize: "15px" }, elements: { card: "my-card" }, layout: { logoPlacement: "none" } });
    expect(merged.variables).toMatchObject({ colorPrimary: "hotpink", fontSize: "15px", colorDanger: "var(--account-danger)" });
    expect(merged.elements).toMatchObject({ card: "my-card", userButtonAvatarBox: "account-avatar" });
    expect((merged as { layout?: unknown }).layout).toEqual({ logoPlacement: "none" });
    expect(withAccountAppearance(undefined).variables.colorPrimary).toBe("var(--account-accent)");
  });

  it("is applied by the provider next to the project's own Clerk options", () => {
    renderToStaticMarkup(
      createElement(AppAuthProvider, {
        publishableKey: "pk_test_x",
        clerkProps: { localization: { locale: "sv-SE" }, appearance: { variables: { colorDanger: "crimson" } } },
        children: null,
      }),
    );
    const props = clerk.providerProps as { appearance: { variables: Record<string, string> }; localization: unknown; publishableKey: string };
    expect(props.publishableKey).toBe("pk_test_x");
    expect(props.localization).toEqual({ locale: "sv-SE" });
    expect(props.appearance.variables.colorPrimary).toBe("var(--account-accent)");
    expect(props.appearance.variables.colorDanger).toBe("crimson");
  });
});

describe("the stylesheet", () => {
  const defaults = [...css.matchAll(/:where\(:root\)\s*\{([^}]*)\}/g)].flatMap((block) => [...(block[1] ?? "").matchAll(/--account-([a-z-]+)\s*:/g)].map((m) => m[1]));

  it("defines a default for each of the seven tokens and nothing else", () => {
    expect([...defaults].sort()).toEqual([...ACCOUNT_TOKENS].sort());
  });

  it("reads only tokens it defines", () => {
    const used = new Set([...css.matchAll(/var\(--account-([a-z-]+)/g)].map((m) => m[1]).filter((name) => name !== "ease-out"));
    for (const name of used) expect(defaults).toContain(name);
  });

  it("resets the size a site's own button rule may set, under a selector that outranks it", () => {
    const rule = css.match(/\.account-control \.account-button \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/min-height:\s*0/);
    expect(rule).toMatch(/height:\s*32px/);
    expect(css).toContain(".account-control .account-button:hover");
  });

  it("styles the class names the appearance gives Clerk's elements", () => {
    for (const className of Object.values(ACCOUNT_ELEMENTS)) expect(css).toContain(`.${className}`);
    expect(css).toContain(".account-button");
  });
});
