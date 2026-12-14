import type { NextRequest } from "next/server";
import { handleDomainReminderRequest } from "@/features/account/server/domain-reminder";
import { validateCsrfOrigin } from "@/lib/csrf";

export async function POST(request: NextRequest) {
  const csrfError = validateCsrfOrigin(request);
  if (csrfError) return csrfError;
  return handleDomainReminderRequest(request);
}
