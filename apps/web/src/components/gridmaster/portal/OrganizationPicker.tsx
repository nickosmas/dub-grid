"use client";

import CustomSelect from "@/components/CustomSelect";
import { useOrganizationNames } from "./usePortalData";

const EVERY = "all";

/** Narrows a list to one organization. The page keeps the choice in its address. */
export function OrganizationPicker({
  orgId,
  onChange,
}: {
  orgId: string | undefined;
  onChange: (orgId: string | undefined) => void;
}) {
  const { data: organizations = [] } = useOrganizationNames();
  if (organizations.length < 2 && !orgId) return null;
  return (
    <CustomSelect
      ariaLabel="Organization"
      value={orgId ?? EVERY}
      options={[
        { value: EVERY, label: "All organizations" },
        ...organizations.map(({ id, name }) => ({ value: id, label: name })),
      ]}
      onChange={(next) => onChange(next === EVERY ? undefined : next)}
    />
  );
}
