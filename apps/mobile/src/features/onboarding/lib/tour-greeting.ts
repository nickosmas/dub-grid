import { everydayGreetings } from "@dubgrid/domain";

/**
 * The tour's Home greeting: Home's own greeting for the hour, never a holiday
 * or a weekday one, since the tour draws Home's everyday blue. With a name it
 * reads as Home does ("Good evening," then the name); without one the comma
 * goes, so it never trails off waiting for a name: "Good evening".
 */
export function getTourGreeting(
  isoDate: string,
  hour: number,
  firstName: string | null,
): { greeting: string; firstName: string | null } {
  const greeting = everydayGreetings(isoDate, hour)[0] ?? "Hello,";
  const name = firstName?.trim().split(/\s+/)[0] || null;
  return name
    ? { greeting, firstName: name }
    : { greeting: greeting.replace(/,$/, ""), firstName: null };
}
