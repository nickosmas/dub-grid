import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { requirePlatformPermission } from "@/lib/api-auth";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";
import { loadPersonSchedule } from "@/features/gridmaster/server/person-activity";

const MAX_DAYS = 62;
const paramsSchema = z.object({ employeeId: z.guid() });
const rangeSchema = z.object({ from: z.iso.date(), to: z.iso.date() }).refine(({ from, to }) => {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  return days >= 0 && days < MAX_DAYS;
});

const NOT_FOUND = "Couldn't find that staff record. Refresh the page and try again.";

export async function GET(req: NextRequest, context: { params: Promise<{ employeeId: string }> }) {
  try {
    const auth = await requirePlatformPermission(req, "impersonation.change");
    if ("response" in auth) return auth.response;

    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return NextResponse.json({ error: NOT_FOUND }, { status: 400 });

    const { searchParams } = req.nextUrl;
    const range =
      searchParams.has("from") || searchParams.has("to")
        ? rangeSchema.safeParse(Object.fromEntries(searchParams))
        : null;
    if (range && !range.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
    }

    const schedule = await loadPersonSchedule(
      getServiceClient(),
      parsed.data.employeeId,
      range?.data,
    );
    if (!schedule) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
    return NextResponse.json({ schedule });
  } catch (error) {
    logger.error({ error }, "gridmaster staff activity GET failed");
    return NextResponse.json(
      { error: "Couldn't load this schedule. Refresh and try again." },
      { status: 500 },
    );
  }
}
