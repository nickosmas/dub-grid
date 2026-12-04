/** A person in a sentence: their name, or "you" when they are the viewer. */
export interface PersonWords {
  /** Mid-sentence: "Ana", "you". */
  name: string;
  /** Sentence start: "Ana", "You". */
  Name: string;
  /** "Ana's", "your". */
  possessive: string;
  /** "Ana's", "Your". */
  Possessive: string;
  /** "is", "are". */
  is: string;
  /** "was", "were". */
  was: string;
}

export function personWords(name: string, isViewer: boolean): PersonWords {
  if (isViewer) {
    return {
      name: "you",
      Name: "You",
      possessive: "your",
      Possessive: "Your",
      is: "are",
      was: "were",
    };
  }
  return {
    name,
    Name: name,
    possessive: `${name}'s`,
    Possessive: `${name}'s`,
    is: "is",
    was: "was",
  };
}
