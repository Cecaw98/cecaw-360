// Formulaire de contre-vérification composé (§4.19, D-022, D-024).
// Le contrôleur saisit SES constats : les champs propres à FORM_COUNTER_VERIFICATION, plus les
// champs comparables du formulaire contrôlé, repris avec leurs codes d'origine. La composition
// est déterministe : (version du formulaire de contre-vérification, version du formulaire
// contrôlé) -> toujours la même définition, ce qui garde un rapport validable après coup.
import type { FormDefinition, FormField } from './engine';

/** Champs du formulaire contrôlé jamais repris : ils décrivent la suite à donner, pas un constat. */
export const NON_COMPARABLE_FIELDS: readonly string[] = ['nextActions', 'nextActionDueDate'];

export const CONTROLLED_SECTION = 'Points contrôlés';

export function counterVerificationForm(
  cv: FormDefinition,
  controlled: FormDefinition,
): FormDefinition {
  const own = new Set(cv.fields.map((f) => f.code));
  const reused: FormField[] = controlled.fields
    .filter((f) => !own.has(f.code) && !NON_COMPARABLE_FIELDS.includes(f.code))
    .map((f) => ({
      ...f,
      section: CONTROLLED_SECTION,
      // Le contrôleur n'est pas toujours en mesure de tout revérifier : un champ laissé vide
      // apparaît « NON_VERIFIABLE » dans la comparaison, il n'est jamais déduit.
      required: false,
      help: f.help
        ? `${f.help} Laisser vide si ce point n’a pas pu être vérifié.`
        : 'Laisser vide si ce point n’a pas pu être vérifié.',
    }));
  const codes = new Set([...own, ...reused.map((f) => f.code)]);
  return {
    ...cv,
    // Les conditions d'affichage ne restent que si le champ de référence existe aussi ici.
    fields: [...cv.fields, ...reused].map((f) => {
      if (!f.showIf || codes.has(f.showIf.field)) return f;
      const { showIf: _dropped, ...rest } = f;
      return rest;
    }),
    // Les règles transverses du formulaire contrôlé (ex. date de promesse future) visent la saisie
    // de l'agent, pas la constatation du contrôleur : elles ne sont pas reprises.
    rules: cv.rules,
  };
}
