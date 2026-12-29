import { describe, expect, it } from "vitest";
import { MAX_SERIES_OCCURRENCES } from "@/lib/constants";
import { latestFunctionDefinition } from "./helpers/sql-inventory";

describe("shift series server bounds", () => {
  const { text } = latestFunctionDefinition("create_shift_series");
  const { text: dates } = latestFunctionDefinition("shift_series_dates");

  it("keeps the database cap aligned with the application limit", () => {
    expect(dates).toContain(
      `LIMIT GREATEST(LEAST(COALESCE(p_max_occurrences, ${MAX_SERIES_OCCURRENCES}), ${MAX_SERIES_OCCURRENCES}), 0)`,
    );
    expect(text).toContain("public.shift_series_dates(");
  });

  it("bounds date scanning even when no weekday matches", () => {
    expect(dates).toMatch(/generate_series\(\s*p_start_date::TIMESTAMP,\s*LEAST\(/);
    expect(dates).toContain(`p_start_date + ${MAX_SERIES_OCCURRENCES} * 14`);
  });

  it("preserves authorization and positive-count checks", () => {
    expect(text).toContain("check_admin_permission_for_org('canManageShiftSeries', p_org_id)");
    expect(text).toContain("public.is_authorized_org(p_org_id)");
    expect(text).toContain("IF p_max_occurrences <= 0 THEN");
  });
});
