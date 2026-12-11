/** What an absence's name most likely means; "none" is a day with no absence at all. */
export type AbsenceReading =
  | "unknown"
  | "bereavement"
  | "leave"
  | "sick"
  | "jury"
  | "training"
  | "holiday"
  | "vacation"
  | "plain"
  | "off"
  | "none";

type NamedReading = Exclude<AbsenceReading, "none">;

const list = (names: string) => names.split("|");

// Gentlest first: when a name fits two groups, the gentler one wins. Spanish,
// French and Filipino names are the ones US care facilities also use.
const GROUPS: ReadonlyArray<readonly [NamedReading, string[]]> = [
  [
    "unknown",
    list(
      "suspended|suspension|disciplinary|discipline|administrative leave|admin leave|no show|no call|ncns|awol|investigation|strike|lockout|domestic violence|safe leave|court|subpoena|witness",
    ),
  ],
  [
    "bereavement",
    list(
      "bereavement|bereaved|funeral|grief|compassionate|death|mourning|miscarriage|pregnancy loss|luto|duelo|fallecimiento|deuil|deces",
    ),
  ],
  [
    "leave",
    list(
      "fmla|family medical|family and medical|family leave|medical leave|maternity|paternity|parental|adoption|baby bonding|leave of absence|loa|disability|workers comp|workers compensation|injury|caregiver leave|military|sabbatical|maternidad|paternidad|incapacidad",
    ),
  ],
  [
    "sick",
    list(
      "sick|ill|illness|flu|covid|unwell|medical|doctor|dr appt|dentist|dental|quarantine|surgery|hospital|mental health|kin care|psl|enfermo|enferma|enfermedad|malade|maladie",
    ),
  ],
  ["jury", list("jury duty|jury|jurado")],
  [
    "training",
    list(
      "training|orientation|inservice|in service|education|continuing education|cme|ceu|conference|workshop|seminar|class",
    ),
  ],
  [
    "holiday",
    list(
      "holiday|christmas|christmas eve|thanksgiving|new year|new years|new years eve|labor day|independence day|july 4|july 4th|4th of july|fourth of july|presidents day|boxing day|canada day|easter|diwali|lunar new year|feriado|festivo|jour ferie",
    ),
  ],
  ["vacation", list("vacation|vacay|vac|honeymoon|staycation|vacaciones|vacances|bakasyon|ferias")],
  [
    "plain",
    list(
      "pto|paid time off|time off|paid leave|unpaid|unpaid leave|lwop|leave without pay|annual leave|personal|personal leave|personal day|personal holiday|floating holiday|religious holiday|memorial day|veterans day|good friday|comp time|comp day|flex time|flex day|vto|voluntary time off|low census|request off|requested off|wellness day|permiso|asueto",
    ),
  ],
  [
    "off",
    list(
      "off|day off|dayoff|rest|rest day|regular day off|rdo|scheduled off|weekend|birthday|dia libre|libre|descanso|repos",
    ),
  ],
];

/** Words that add nothing to a name's meaning. */
const FILLER = new Set(
  list(
    "a|the|and|of|for|my|your|day|days|leave|paid|approved|full|half|scheduled|regular|planned|federal|public|bank|national|dia|de",
  ),
);

const KNOWN_WORDS = new Set(
  GROUPS.flatMap(([, names]) => names.flatMap((name) => name.split(" "))),
);

/** Real words one letter away from a known one, so never read as a misspelling of it. */
const NOT_TYPOS = new Set(list("vocation|vocational|personnel|recall|meeting|testing"));

const MIN_TYPO_LENGTH = 6;

export function normalizeAbsenceName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ.'’]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function singular(word: string): string {
  return word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}

/** Whether two words differ by one letter added, dropped, changed or swapped with its neighbor. */
function isOneLetterApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const restA = a.slice(start, endA);
  const restB = b.slice(start, endB);
  if (restA.length <= 1 && restB.length <= 1) return true;
  return restA.length === 2 && restB.length === 2 && restA[0] === restB[1] && restA[1] === restB[0];
}

function repairWord(word: string): string {
  if (KNOWN_WORDS.has(word) || FILLER.has(word) || NOT_TYPOS.has(word)) return word;
  const one = singular(word);
  if (KNOWN_WORDS.has(one) || FILLER.has(one)) return one;
  if (word.length < MIN_TYPO_LENGTH) return word;
  const near = [...KNOWN_WORDS].filter(
    (known) => known.length >= MIN_TYPO_LENGTH && isOneLetterApart(word, known),
  );
  return near.length === 1 ? near[0] : word;
}

/** Longest phrases first, so "medical leave" is read before "medical". */
const PHRASES = GROUPS.flatMap(([reading, names]) =>
  names.map((name) => ({ reading, words: name.split(" ").map(repairWord) })),
).sort((a, b) => b.words.length - a.words.length);

/** Letters `normalizeAbsenceName` drops: a script the list doesn't hold. */
const OTHER_SCRIPT = /[\u0370-\u1dbf\u3040-\ud7ff\uf900-\ufaff]/;

const ALTERNATIVES = /[/|,+]|\bor\b/i;

/**
 * What an organization's own name for an absence most likely means. A happy or
 * plain reading needs every word understood ("Vacation Denied" is neither), so
 * a name the list doesn't know falls back to wording that is always true.
 */
export function readAbsenceName(name: string): AbsenceReading {
  const words = normalizeAbsenceName(name).split(" ").filter(Boolean).map(repairWord);
  if (words.length === 0) return OTHER_SCRIPT.test(name) ? "unknown" : "none";

  const used = words.map(() => false);
  const found = new Set<NamedReading>();
  for (const phrase of PHRASES) {
    for (let at = 0; at + phrase.words.length <= words.length; at += 1) {
      if (phrase.words.every((word, i) => words[at + i] === word && !used[at + i])) {
        phrase.words.forEach((_, i) => {
          used[at + i] = true;
        });
        found.add(phrase.reading);
      }
    }
  }

  if (found.size === 0) return "unknown";
  if (ALTERNATIVES.test(name) && found.size > 1) return found.has("unknown") ? "unknown" : "plain";
  const reading = GROUPS.find(([group]) => found.has(group))![0];
  const isLight = isHappyReading(reading) || reading === "plain";
  const hasUnknownWord =
    OTHER_SCRIPT.test(name) || words.some((word, i) => !used[i] && !FILLER.has(word));
  return isLight && hasUnknownWord ? "unknown" : reading;
}

/** A reading a headline may say "Enjoy" about. */
export function isHappyReading(reading: AbsenceReading): boolean {
  return reading === "off" || reading === "vacation" || reading === "holiday";
}
