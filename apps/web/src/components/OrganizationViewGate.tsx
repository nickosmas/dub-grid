"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { EmptyState } from "@/components/EmptyState";
import { PageContainer } from "@/components/PageContainer";
import { readOrganizationViewCookie } from "@/lib/organization-view-cookie";

const neverChanges = () => () => {};

/** Whether this browser is viewing an organization; the banner leaves when that ends. */
export function useIsOrganizationView(): boolean {
  return useSyncExternalStore(
    neverChanges,
    () => readOrganizationViewCookie() !== null,
    () => false,
  );
}

/** Stands in for a page that belongs to one person's own account. */
export function OrganizationViewGate({
  heading,
  description,
  children,
}: {
  heading: string;
  description: string;
  children: ReactNode;
}) {
  if (!useIsOrganizationView()) return children;
  return (
    <PageContainer maxWidth={820}>
      <EmptyState heading={heading} description={description} />
    </PageContainer>
  );
}
