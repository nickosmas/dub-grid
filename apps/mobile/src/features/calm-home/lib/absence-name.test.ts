import { describe, expect, it } from "vitest";
import { isHappyReading, readAbsenceName, type AbsenceReading } from "./absence-name";

const NAMES: Partial<Record<AbsenceReading, string>> = {
  off: "Off|OFF|Day Off|Days Off|RDO|Regular Day Off|Rest Day|Scheduled Off|Weekend Off|Día Libre|Descanso|Scheduled Day Off",
  vacation:
    "Vacation|VACATION|Vacations|Vacation Day|Paid Vacation|Vacaton|Vacaciones|Honeymoon|Vacation Leave|Vacation (Paid)",
  holiday:
    "Holiday|Thanksgiving|Christmas Eve|New Year's Day|Public Holiday|Bank Holiday|Paid Holiday|Feriado|Federal Holiday|Thanksgiving Holiday",
  plain:
    "PTO|P.T.O.|Paid Time Off|Personal|Personal Day|Unpaid Leave|LWOP|Annual Leave|Floating Holiday|Low Census|Comp Time|Request Off|Memorial Day|PTO/Sick|Vacation/Sick|Vacation or Bereavement|Time Off|Unpaid Day Off|Flex Day",
  sick: "Sick|Sick Leave|Sick Day|Paid Sick Leave|Sick - Unpaid|Ill|COVID-19|Doctor Appointment|Surgery|Enfermedad|Sick Child|PTO - Sick|Mental Health Day|Medical Appointment|PSL",
  bereavement:
    "Bereavement|Bereavment|Bereavement Leave|Funeral|Compassionate Leave|Death in Family|Luto|Bereavement Day Off|Funeral Leave|Paid Bereavement",
  leave:
    "FMLA|Family / Medical Leave|Maternity Leave|Leave of Absence|LOA|Military Leave|Parental Leave|Short Term Disability|Workers Comp|Family and Medical Leave",
  jury: "Jury Duty|Jury|Civic/Jury Duty",
  training: "Training|Education / Training|Orientation|In-Service|CME|Conference",
  unknown:
    "Volunteer Day|Suspended|No Call No Show|Admin Leave|Holiday Pay|Holiday Worked|Vacation Relief|Vacation Denied|Off Site Meeting|On Call|X|V|S|Blue Day|Vocation Day|Court|Off Cycle|Kick Off|Not Off|Vacation Cancelled|Sabbath Service|Working Holiday|Rest of shift covered|病假|病假 Off|Отпуск",
};
const CASES = Object.entries(NAMES).flatMap(([reading, names]) =>
  names.split("|").map((name) => [name, reading] as const),
);

describe("readAbsenceName", () => {
  it.each(CASES)("reads %s as %s", (name, reading) => {
    expect(readAbsenceName(name)).toBe(reading);
  });

  it("has no reading for a day with no name", () => {
    expect(readAbsenceName("")).toBe("none");
    expect(readAbsenceName("  - ")).toBe("none");
  });

  it("is happy only about days off, vacations and holidays", () => {
    expect(
      CASES.filter(([name]) => isHappyReading(readAbsenceName(name))).map(([, reading]) => reading),
    ).not.toContain("unknown");
    expect(isHappyReading("plain")).toBe(false);
    expect(isHappyReading("sick")).toBe(false);
  });
});
