// reasons.js — every decision carries a reason object (NFR-8):
//   { ruleId, textKey, params, text, rulesVersion }
// text is rendered when the decision is made and stored frozen, so history
// still reads correctly after rules or wording change.

export const RULES_VERSION = 'phase1-2026-12-17';

export function reason(ruleId, params = {}, t = k => k) {
  const textKey = `reason.${ruleId}`;
  return { ruleId, textKey, params, text: t(textKey, params), rulesVersion: RULES_VERSION };
}
