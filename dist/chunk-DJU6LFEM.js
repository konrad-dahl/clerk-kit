// src/account/appearance.ts
var ACCOUNT_TOKENS = ["accent", "accent-text", "surface", "text", "text-muted", "border", "danger"];
var VARIABLE_TOKENS = {
  colorPrimary: "accent",
  colorPrimaryForeground: "accent-text",
  colorBackground: "surface",
  colorInput: "surface",
  colorForeground: "text",
  colorInputForeground: "text",
  colorNeutral: "text",
  colorMutedForeground: "text-muted",
  colorBorder: "border",
  colorDanger: "danger"
};
var ACCOUNT_ELEMENTS = {
  userButtonTrigger: "account-trigger",
  userButtonAvatarBox: "account-avatar"
};
function accountAppearance(options = {}) {
  const variables = {};
  for (const [variable, token] of Object.entries(VARIABLE_TOKENS)) {
    const property = `--account-${token}`;
    const value = options.read?.(property)?.trim();
    variables[variable] = value ? value : `var(${property})`;
  }
  return { variables, elements: ACCOUNT_ELEMENTS };
}
function computedTokenReader(element = document.documentElement) {
  const style = getComputedStyle(element);
  return (property) => style.getPropertyValue(property);
}
function withAccountAppearance(project, base = accountAppearance()) {
  return {
    ...project,
    variables: { ...base.variables, ...project?.variables },
    elements: { ...base.elements, ...project?.elements }
  };
}

export {
  ACCOUNT_TOKENS,
  ACCOUNT_ELEMENTS,
  accountAppearance,
  computedTokenReader,
  withAccountAppearance
};
