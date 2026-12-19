export interface DayMarkState {
  isSelected: boolean;
  isToday: boolean;
  isDisabled: boolean;
  isCurrentMonth: boolean;
}

/**
 * A calendar day's classes. One shape for every mark, as on the phone: the
 * chosen day is a dark circle, today a red number, and today once chosen a red
 * circle (owner, 2026-12-19).
 */
export function dayMarkClass(day: DayMarkState): string {
  if (day.isSelected && day.isToday) {
    return "bg-[var(--dg-color-today)] font-bold text-[var(--dg-color-on-today)]";
  }
  if (day.isSelected) {
    return "bg-[var(--dg-color-text-primary)] font-semibold text-[var(--dg-color-surface)]";
  }
  if (day.isDisabled) return "cursor-not-allowed text-[var(--dg-color-text-faint)] opacity-35";
  const ink = day.isToday
    ? "font-bold text-[var(--dg-color-today)]"
    : day.isCurrentMonth
      ? "text-[var(--dg-color-text-primary)]"
      : "text-[var(--dg-color-text-faint)]";
  return `${ink} hover:bg-[var(--dg-color-bg-secondary)]`;
}
