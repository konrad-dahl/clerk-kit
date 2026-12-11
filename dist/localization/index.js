// src/localization/index.ts
var swedishGaps = {
  signIn: {
    start: { titleCombined: "Forts\xE4tt till {{applicationName}}" },
    emailLink: {
      verifiedTransferable: {
        title: "E-postadressen \xE4r verifierad",
        subtitle: "G\xE5 tillbaka till den ursprungliga fliken f\xF6r att forts\xE4tta"
      }
    },
    passwordCompromised: { title: "L\xF6senordet \xE4r komprometterat" },
    passwordUntrusted: { title: "L\xF6senordet \xE4r inte betrott" },
    protectCheck: {
      loading: "Laddar\u2026",
      retryButton: "F\xF6rs\xF6k igen",
      subtitle: "V\xE4nta medan vi verifierar din beg\xE4ran.",
      title: "Verifierar din beg\xE4ran"
    }
  },
  signUp: {
    protectCheck: {
      loading: "Laddar\u2026",
      retryButton: "F\xF6rs\xF6k igen",
      subtitle: "V\xE4nta medan vi verifierar din beg\xE4ran.",
      title: "Verifierar din beg\xE4ran"
    }
  },
  userButton: {
    action__closeUserMenu: "St\xE4ng anv\xE4ndarmenyn",
    action__openUserMenu: "\xD6ppna anv\xE4ndarmenyn"
  },
  actionBlocked: {
    subtitle: "Av s\xE4kerhetssk\xE4l kunde beg\xE4ran inte slutf\xF6ras.",
    title: "Vi kunde inte slutf\xF6ra beg\xE4ran",
    traceIdLabel: "Referens"
  },
  formFieldInput__emailAddress_format: "Exempel p\xE5 format: namn@example.com",
  formFieldInputPlaceholder__signUpPassword: "Skapa ett l\xF6senord",
  identityPreviewEditButton__emailAddress: "\xC4ndra e-postadress",
  identityPreviewEditButton__identifier: "\xC4ndra identifierare",
  identityPreviewEditButton__phoneNumber: "\xC4ndra telefonnummer",
  taskResetPassword: {
    formButtonPrimary: "\xC5terst\xE4ll l\xF6senord",
    signOut: { actionLink: "Logga ut", actionText: "Inloggad som {{identifier}}" },
    subtitle: "Ditt konto beh\xF6ver ett nytt l\xF6senord innan du kan forts\xE4tta",
    title: "\xC5terst\xE4ll ditt l\xF6senord"
  },
  reverification: {
    alternativeMethods: { blockButton__passkey: "Anv\xE4nd din passkey" },
    passkey: {
      blockButton__passkey: "Anv\xE4nd din passkey",
      subtitle: "Med din passkey bekr\xE4ftar du din identitet. Din enhet kan be om ditt fingeravtryck, ditt ansikte eller sk\xE4rml\xE5set.",
      title: "Anv\xE4nd din passkey"
    }
  },
  userProfile: {
    emailAddressPage: { formHint: "Du m\xE5ste verifiera den h\xE4r e-postadressen innan den kan l\xE4ggas till i ditt konto." },
    start: { passkeysSection: { primaryButton: "L\xE4gg till en passkey" } }
  },
  unstable__errors: {
    action_blocked: "\xC5tg\xE4rden kunde inte slutf\xF6ras. F\xF6rs\xF6k igen senare eller kontakta supporten om problemet kvarst\xE5r.",
    form_new_password_matches_current: "Det nya l\xF6senordet f\xE5r inte vara detsamma som det nuvarande.",
    form_password_matches_identifier: "L\xF6senordet f\xE5r inte vara samma som din e-postadress, ditt telefonnummer eller ditt anv\xE4ndarnamn. V\xE4lj ett annat l\xF6senord f\xF6r kontots s\xE4kerhet.",
    form_password_untrusted__sign_in: "Ditt l\xF6senord kan vara komprometterat. F\xF6r att skydda ditt konto, forts\xE4tt med en annan inloggningsmetod. Du m\xE5ste \xE5terst\xE4lla ditt l\xF6senord efter inloggningen.",
    oauth_access_denied: "Du gav inte \xE5tkomst till ditt konto.",
    protect_check_execution_failed: "Verifieringen slutf\xF6rdes inte. F\xF6rs\xF6k igen.",
    protect_check_invalid_script: "Det gick inte att ladda verifieringen. Kontakta supporten om problemet kvarst\xE5r.",
    protect_check_invalid_sdk_url: "Verifieringen kunde inte starta. Kontakta supporten.",
    protect_check_required: "Den h\xE4r inloggningen kr\xE4ver ett extra verifieringssteg som inte kan visas h\xE4r. F\xF6rs\xF6k igen eller anv\xE4nd en annan inloggningsmetod.",
    protect_check_script_load_failed: "Det gick inte att ladda verifieringen. Det kan bero p\xE5 ett n\xE4tverksproblem eller p\xE5 en Content Security Policy som blockerar verifieringsskriptet. F\xF6rs\xF6k igen eller kontakta supporten.",
    protect_check_timed_out: "Verifieringen slutf\xF6rdes inte i tid. F\xF6rs\xF6k igen.",
    protect_check_unsupported_environment: "Verifieringen st\xF6ds inte i den h\xE4r milj\xF6n. Forts\xE4tt i en vanlig webbl\xE4sare eller kontakta supporten.",
    ticket_expired_code: "L\xE4nken har g\xE5tt ut. B\xF6rja om eller beg\xE4r en ny l\xE4nk.",
    ticket_invalid_code: "L\xE4nken \xE4r inte l\xE4ngre giltig eller har redan anv\xE4nts. B\xF6rja om eller beg\xE4r en ny l\xE4nk.",
    too_many_unverified_identifications: "Det finns f\xF6r m\xE5nga v\xE4ntande verifieringar p\xE5 kontot. Ta bort en overifierad e-postadress, ett telefonnummer eller en pl\xE5nbok som du inte l\xE4ngre beh\xF6ver, eller v\xE4nta n\xE5gra minuter tills en ofullst\xE4ndig passkey-installation har g\xE5tt ut, och f\xF6rs\xF6k sedan igen."
  }
};
var isTree = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function fillGaps(base, gaps) {
  const out = { ...base };
  for (const [key, fill] of Object.entries(gaps)) {
    const have = out[key];
    if (isTree(fill)) out[key] = fillGaps(isTree(have) ? have : {}, fill);
    else if (have === void 0 || have === null) out[key] = fill;
  }
  return out;
}
function withSwedishGaps(svSE) {
  return fillGaps(svSE, swedishGaps);
}
export {
  fillGaps,
  swedishGaps,
  withSwedishGaps
};
