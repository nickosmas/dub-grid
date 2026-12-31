/** What a list of deleted organizations shows. */
export interface DeletedOrganizationSummary {
  id: string;
  name: string;
  slug: string | null;
  joinedAt: string | null;
  /** When it was closed, 90 days or more before it was deleted for good. */
  leftAt: string;
  deletedAt: string;
}

export interface DeletedOrganizationBilling {
  status: string | null;
  stripeCustomerId: string | null;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  subscriptions: {
    stripeSubscriptionId: string | null;
    status: string;
    seats: number;
    startedAt: string;
    canceledAt: string | null;
  }[];
}

export interface DeletedOrganizationInvoice {
  stripeInvoiceId: string;
  kind: "paid" | "failed";
  amountCents: number;
  currency: string;
  occurredAt: string;
}

export interface DeletedOrganizationSeats {
  seats: number;
  recordedAt: string;
}

export interface DeletedOrganizationNote {
  id: string;
  body: string;
  createdAt: string;
  dueOn: string | null;
  doneAt: string | null;
}

export interface DeletedOrganizationVisit {
  /** The organization seen as one of its members, or a member's own account used. */
  kind: "view" | "account";
  startedAt: string;
  endedAt: string | null;
}

/** Everything DubGrid keeps of one. A part the reader's roles don't reach is null. */
export interface DeletedOrganization extends DeletedOrganizationSummary {
  staffCount: number;
  superAdmins: {
    userId: string;
    name: string | null;
    joinedAt: string;
    leftAt: string | null;
  }[];
  billing: DeletedOrganizationBilling | null;
  seatHistory: DeletedOrganizationSeats[] | null;
  invoices: DeletedOrganizationInvoice[] | null;
  notes: DeletedOrganizationNote[] | null;
  visits: DeletedOrganizationVisit[] | null;
}
