export const STEPS = [
  { key: "details", label: "Details" },
  { key: "super-admin", label: "Super Admin" },
  { key: "decision", label: "" },
  { key: "config", label: "Config" },
  { key: "employees", label: "Employees" },
  { key: "invitations", label: "Invitations" },
] as const;

export type StepKey = (typeof STEPS)[number]["key"];
