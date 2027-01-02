/**
 * Organization labels ("Schedule Areas", "Wings", "Certifications") are stored in
 * their plural, title-cased display form. These put one into a sentence or a
 * column heading without hardcoding the default term.
 */

const SAME_IN_BOTH = /(?:^|[^a-z])(?:series|species)$/i;

/** "Specialties" as "Specialty", keeping the label's own capitals. */
export function singularLabel(label: string): string {
  const text = label.trim();
  if (SAME_IN_BOTH.test(text)) return text;
  // "Ties" and "Pies" have one letter before the ending and only lose the s.
  if (/[a-z]{2,}ies$/i.test(text)) {
    return text.replace(/ies$/i, (ending) => (ending === "IES" ? "Y" : "y"));
  }
  // "Classes", "Branches", "Boxes", "Statuses"; but "Houses" only loses the s.
  if (/(?:ss|sh|ch|x|zz|[^aeiou\W]us)es$/i.test(text)) return text.slice(0, -2);
  // Already singular: "Class", "Status", "Basis".
  if (/(?:ss|us|is)$/i.test(text)) return text;
  return text.replace(/s$/i, "");
}

/** "Wings" as "wing". */
export function singularLabelNoun(label: string): string {
  return singularLabel(label).toLowerCase();
}

/** "Wings" as "wings". */
export function pluralLabelNoun(label: string): string {
  return label.trim().toLowerCase();
}

/** "focus area" as "Focus area", to start a heading or a column. */
export function capitalizeFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
