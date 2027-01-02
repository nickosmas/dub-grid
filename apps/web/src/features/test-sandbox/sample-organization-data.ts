import { DEFAULT_PREDEFINED_COLOR } from "@/lib/colors";
/**
 * The made-up facility DubGrid's own team learns in. Every name is invented,
 * every email is at example.com and every phone number is in 555-0100 to
 * 555-0199, the range kept for fiction.
 */
export const SAMPLE_ORGANIZATION = {
  name: "Maple Grove (Sample)",
  timezone: "America/Los_Angeles",
  address: "100 Example Street, Sampletown, CA 90000",
  address_line_1: "100 Example Street",
  address_city: "Sampletown",
  address_state: "CA",
  address_postal_code: "90000",
  address_country: "US",
  phone: "(555) 555-0100",
  shift_display_mode: "code",
  default_shift_enabled: true,
  coverage_rule_config: { mentoredCoverageCreditPercent: 100 },
};

const DAY = { name: "Day Shift", abbr: "D", start_time: "07:00", end_time: "15:00" };
const EVENING = { name: "Evening Shift", abbr: "E", start_time: "15:00", end_time: "23:00" };
const NIGHT = { name: "Night Shift", abbr: "N", start_time: "23:00", end_time: "07:00" };

export const SAMPLE_AREAS = [
  {
    name: "Memory Care",
    color: "#BFDBFE",
    shifts: [
      { ...DAY, color: "#9BEDF3", minStaff: 3 },
      { ...EVENING, color: "#F9EE82", minStaff: 2 },
      { ...NIGHT, color: "#FECFE3", minStaff: 1 },
    ],
  },
  {
    name: "Assisted Living",
    color: "#A7F3D0",
    shifts: [
      { ...DAY, color: "#B9DAFF", minStaff: 3 },
      { ...EVENING, color: "#F5D2B6", minStaff: 2 },
    ],
  },
  {
    name: "Respite Care",
    color: "#DDD6FE",
    shifts: [{ ...DAY, color: "#CAFADF", minStaff: 2 }],
  },
];

export const SAMPLE_CERTIFICATIONS = [
  { name: "Registered Nurse", abbr: "RN" },
  { name: "Licensed Practical Nurse", abbr: "LPN" },
  { name: "Certified Nursing Assistant", abbr: "CNA" },
];

export const SAMPLE_ROLES = [
  { name: "Charge Nurse", abbr: "CN", is_schedule_role: true },
  { name: "Med Tech", abbr: "MT", is_schedule_role: true },
];

export const SAMPLE_ABSENCES = [
  {
    name: "Off",
    label: "X",
    color: DEFAULT_PREDEFINED_COLOR.bg,
    text_color: DEFAULT_PREDEFINED_COLOR.text,
  },
  { name: "Vacation", label: "V", color: "#9BEDF3", text_color: "#0B565B" },
  { name: "Sick", label: "S", color: "#FECFE3", text_color: "#64022C" },
  { name: "Paid Time Off", label: "PTO", color: "#F9EE82", text_color: "#615905" },
  { name: "Bereavement", label: "B", color: "#C9EFFF", text_color: "#004866" },
];

export const SAMPLE_NOTES = [
  { name: "Shower", color: "#FDE68A" },
  { name: "Weight Check", color: "#FED7AA" },
];

/** The staff of each area, in SAMPLE_AREAS order. */
const NAMES_BY_AREA = [
  [
    "Ada Lindqvist",
    "Bruno Castellan",
    "Celia Marrow",
    "Dov Ashgrove",
    "Elin Tarrant",
    "Felix Oduya",
    "Greta Holloway",
    "Hugo Peralta",
    "Imani Birch",
    "Jonas Whitlock",
    "Keiko Farrow",
  ],
  [
    "Lena Abernath",
    "Marco Dellwood",
    "Nadia Quill",
    "Otis Penhallow",
    "Priya Sandoval",
    "Quentin Maro",
    "Rosa Elmhurst",
    "Silas Nakagawa",
    "Tessa Bramble",
    "Umar Fairweather",
  ],
  ["Vera Coldwell", "Wes Okonjo", "Yara Thistle", "Zane Merriman"],
];

export interface SampleStaffMember {
  isOwner: boolean;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string;
  isPartTime: boolean;
  /** Places in SAMPLE_AREAS, SAMPLE_CERTIFICATIONS and SAMPLE_ROLES. */
  areas: number[];
  certification: number;
  role: number | null;
}

/** The team member, then everyone made up. */
export function samplePeople(owner: { firstName: string; lastName: string }): SampleStaffMember[] {
  const phoneOf = (index: number) => `(555) 555-${String(101 + index).padStart(4, "0")}`;
  const staff = NAMES_BY_AREA.flatMap((names, area) =>
    names.map((name, index) => ({ name, area, index })),
  );
  return [
    {
      isOwner: true,
      ...owner,
      email: null,
      phone: "",
      isPartTime: false,
      areas: [0],
      certification: 0,
      role: 0,
    },
    ...staff.map(({ name, area, index }, place): SampleStaffMember => {
      const [firstName = "", lastName = ""] = name.split(" ");
      return {
        isOwner: false,
        firstName,
        lastName,
        email: `${firstName}.${lastName}@example.com`.toLowerCase(),
        phone: phoneOf(place),
        isPartTime: index % 5 === 4,
        areas: [area],
        certification: index % 3,
        role: index === 0 ? 0 : index % 4 === 3 ? 1 : null,
      };
    }),
  ];
}
