import { handleDomainReminderRequest } from "@/features/account/server/domain-reminder";

export async function POST(request: Request): Promise<Response> {
  return handleDomainReminderRequest(request);
}
