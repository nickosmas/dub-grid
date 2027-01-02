import { indefiniteArticle, singularLabelNoun } from "@dubgrid/domain";

/** "a role", "an area", "a unit": an organization's own label may be anything. */
export function withArticle(noun: string): string {
  return `${indefiniteArticle(noun)} ${noun}`;
}

/**
 * Who holds one of the organization's certifications. Only an organization that
 * calls them certifications has "certified" staff; another has staff "with a license".
 */
export function certificationHolderWords(certificationLabel: string): {
  any: string;
  none: string;
  /** Follows a count: "12 of 40 are certified". */
  countPhrase: (total: number) => string;
} {
  const noun = singularLabelNoun(certificationLabel);
  if (/certif/i.test(noun)) {
    return {
      any: "Certified staff",
      none: "Not certified",
      countPhrase: (total) => `of ${total} ${total === 1 ? "is" : "are"} certified`,
    };
  }
  return {
    any: `Staff with ${withArticle(noun)}`,
    none: `No ${noun}`,
    countPhrase: (total) => `of ${total} ${total === 1 ? "has" : "have"} ${withArticle(noun)}`,
  };
}
