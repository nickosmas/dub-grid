import { androidAssetLinks, domainFileResponse } from "@/lib/app-links";

export function GET() {
  return domainFileResponse(androidAssetLinks());
}
