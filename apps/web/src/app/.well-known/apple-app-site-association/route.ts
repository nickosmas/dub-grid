import { appleAppSiteAssociation, domainFileResponse } from "@/lib/app-links";

export function GET() {
  return domainFileResponse(appleAppSiteAssociation());
}
