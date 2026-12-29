"use client";

import { useDeferredValue, useState } from "react";
import CustomSelect from "@/components/CustomSelect";
import type { EmailResult } from "@/features/gridmaster/emails";
import { CountedByOrganization } from "./ByOrganization";
import { EmailTable } from "./EmailTable";
import { usePortal, type PortalPlace } from "./navigation";
import { PortalHeading } from "./PortalCard";
import { FindBox } from "./PortalFind";

type EmailsPlace = Extract<PortalPlace, { page: "emails" }>;

const EVERY = "all";
const NO_ORG = "none";
const RESULTS: { value: EmailResult | typeof EVERY; label: string }[] = [
  { value: EVERY, label: "Any result" },
  { value: "not-delivered", label: "Not delivered" },
  { value: "waiting", label: "No result yet" },
  { value: "delivered", label: "Delivered" },
  { value: "spam", label: "Marked as spam" },
];

/** Every email the app sent in the last 90 days, by organization, and whether it arrived. */
export default function PortalEmails({ place }: { place: EmailsPlace }) {
  const { switchTo } = usePortal();
  const [term, setTerm] = useState("");
  const search = useDeferredValue(term.trim()) || undefined;
  const { orgId, noOrg, view: result } = place;
  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading title="Email" subtitle="Every email DubGrid sent in the last 90 days." />
      <CountedByOrganization
        orgId={orgId}
        onChange={(next) => switchTo({ page: "emails", view: result, orgId: next })}
        query={{ of: "emails", result, search }}
        noun={["email"]}
        others={{
          title: "Not about an organization",
          items: [{ value: NO_ORG, label: "Account emails" }],
          value: noOrg ? NO_ORG : undefined,
          onChange: () => switchTo({ page: "emails", view: result, noOrg: true }),
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[200px] flex-1">
            <FindBox value={term} onChange={setTerm} label="Email address" />
          </div>
          <CustomSelect
            ariaLabel="Result"
            value={result ?? EVERY}
            options={RESULTS}
            onChange={(next) =>
              switchTo({ ...place, view: next === EVERY ? undefined : (next as EmailResult) })
            }
          />
        </div>
        <EmailTable
          query={{ orgId, noOrg, result, search }}
          only={orgId || noOrg ? "organization" : undefined}
        />
      </CountedByOrganization>
    </div>
  );
}
