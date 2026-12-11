// Clerk's Swedish package (`svSE` in `@clerk/localizations`) leaves some strings undefined, and Clerk then shows its English
// text in the middle of a Swedish widget: the sign-in card's heading ("Continue to ..."), the bot check, a few errors and
// the labels of the account menu. This file holds the Swedish for the ones the sites can reach, and `withSwedishGaps` fills
// exactly the undefined ones, so a string Clerk translates later wins over ours.
// The kit does not depend on `@clerk/localizations`: the site passes its own `svSE` in.

export type LocalizationTree = { [key: string]: string | LocalizationTree | undefined };

/** The Swedish for the strings `svSE` lacks (contract section 12). Placeholders such as {{applicationName}} stay as Clerk writes them. */
export const swedishGaps: LocalizationTree = {
  signIn: {
    start: { titleCombined: "Fortsätt till {{applicationName}}" },
    emailLink: {
      verifiedTransferable: {
        title: "E-postadressen är verifierad",
        subtitle: "Gå tillbaka till den ursprungliga fliken för att fortsätta",
      },
    },
    passwordCompromised: { title: "Lösenordet är komprometterat" },
    passwordUntrusted: { title: "Lösenordet är inte betrott" },
    protectCheck: {
      loading: "Laddar…",
      retryButton: "Försök igen",
      subtitle: "Vänta medan vi verifierar din begäran.",
      title: "Verifierar din begäran",
    },
  },
  signUp: {
    protectCheck: {
      loading: "Laddar…",
      retryButton: "Försök igen",
      subtitle: "Vänta medan vi verifierar din begäran.",
      title: "Verifierar din begäran",
    },
  },
  userButton: {
    action__closeUserMenu: "Stäng användarmenyn",
    action__openUserMenu: "Öppna användarmenyn",
  },
  actionBlocked: {
    subtitle: "Av säkerhetsskäl kunde begäran inte slutföras.",
    title: "Vi kunde inte slutföra begäran",
    traceIdLabel: "Referens",
  },
  formFieldInput__emailAddress_format: "Exempel på format: namn@example.com",
  formFieldInputPlaceholder__signUpPassword: "Skapa ett lösenord",
  identityPreviewEditButton__emailAddress: "Ändra e-postadress",
  identityPreviewEditButton__identifier: "Ändra identifierare",
  identityPreviewEditButton__phoneNumber: "Ändra telefonnummer",
  taskResetPassword: {
    formButtonPrimary: "Återställ lösenord",
    signOut: { actionLink: "Logga ut", actionText: "Inloggad som {{identifier}}" },
    subtitle: "Ditt konto behöver ett nytt lösenord innan du kan fortsätta",
    title: "Återställ ditt lösenord",
  },
  reverification: {
    alternativeMethods: { blockButton__passkey: "Använd din passkey" },
    passkey: {
      blockButton__passkey: "Använd din passkey",
      subtitle: "Med din passkey bekräftar du din identitet. Din enhet kan be om ditt fingeravtryck, ditt ansikte eller skärmlåset.",
      title: "Använd din passkey",
    },
  },
  userProfile: {
    emailAddressPage: { formHint: "Du måste verifiera den här e-postadressen innan den kan läggas till i ditt konto." },
    start: { passkeysSection: { primaryButton: "Lägg till en passkey" } },
  },
  unstable__errors: {
    action_blocked: "Åtgärden kunde inte slutföras. Försök igen senare eller kontakta supporten om problemet kvarstår.",
    form_new_password_matches_current: "Det nya lösenordet får inte vara detsamma som det nuvarande.",
    form_password_matches_identifier:
      "Lösenordet får inte vara samma som din e-postadress, ditt telefonnummer eller ditt användarnamn. Välj ett annat lösenord för kontots säkerhet.",
    form_password_untrusted__sign_in:
      "Ditt lösenord kan vara komprometterat. För att skydda ditt konto, fortsätt med en annan inloggningsmetod. Du måste återställa ditt lösenord efter inloggningen.",
    oauth_access_denied: "Du gav inte åtkomst till ditt konto.",
    protect_check_execution_failed: "Verifieringen slutfördes inte. Försök igen.",
    protect_check_invalid_script: "Det gick inte att ladda verifieringen. Kontakta supporten om problemet kvarstår.",
    protect_check_invalid_sdk_url: "Verifieringen kunde inte starta. Kontakta supporten.",
    protect_check_required:
      "Den här inloggningen kräver ett extra verifieringssteg som inte kan visas här. Försök igen eller använd en annan inloggningsmetod.",
    protect_check_script_load_failed:
      "Det gick inte att ladda verifieringen. Det kan bero på ett nätverksproblem eller på en Content Security Policy som blockerar verifieringsskriptet. Försök igen eller kontakta supporten.",
    protect_check_timed_out: "Verifieringen slutfördes inte i tid. Försök igen.",
    protect_check_unsupported_environment:
      "Verifieringen stöds inte i den här miljön. Fortsätt i en vanlig webbläsare eller kontakta supporten.",
    ticket_expired_code: "Länken har gått ut. Börja om eller begär en ny länk.",
    ticket_invalid_code: "Länken är inte längre giltig eller har redan använts. Börja om eller begär en ny länk.",
    too_many_unverified_identifications:
      "Det finns för många väntande verifieringar på kontot. Ta bort en overifierad e-postadress, ett telefonnummer eller en plånbok som du inte längre behöver, eller vänta några minuter tills en ofullständig passkey-installation har gått ut, och försök sedan igen.",
  },
};

const isTree = (value: unknown): value is LocalizationTree => typeof value === "object" && value !== null && !Array.isArray(value);

/** `base` with every undefined string filled from `gaps`. A string `base` already holds is never replaced, and `base` is not changed. */
export function fillGaps<T extends object>(base: T, gaps: LocalizationTree): T {
  const out: LocalizationTree = { ...(base as LocalizationTree) };
  for (const [key, fill] of Object.entries(gaps)) {
    const have = out[key];
    if (isTree(fill)) out[key] = fillGaps(isTree(have) ? have : {}, fill);
    else if (have === undefined || have === null) out[key] = fill;
  }
  return out as T;
}

/**
 * Clerk's Swedish package with its English holes filled: `clerkProps={{ localization: withSwedishGaps(svSE) }}` in the React part,
 * `<ClerkProvider localization={withSwedishGaps(svSE)}>` in Next.js.
 */
export function withSwedishGaps<T extends object>(svSE: T): T {
  return fillGaps(svSE, swedishGaps);
}
