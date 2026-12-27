# Platform role separation plan

**Status:** Approved first rearchitecture priority

**Decision owner:** The DubGrid founder is the initial and sole Platform Owner.

**Audience:** Internal engineering and the platform team. This document is not
customer documentation.

**Implementation boundary:** This is the only approved rearchitecture
workstream. It starts after the active schedule-notes fix is completed or
explicitly handed off. It does not authorize Operations Console separation,
customer API convergence, Worker/eventing, or any other wider-rearchitecture
work.

## 0. As built (item 69, 2026-12-26)

This section replaces the parts of the plan below that it contradicts.

- **The Owner is the account whose `platform_role` is `gridmaster`.** Nothing
  about that account changes: `is_gridmaster()`, every policy and every function
  still recognize it, and only it.
- **Every other team member has a row in `platform_role_assignments`** (migration 180) and `platform_role = 'none'`. The database therefore refuses them
  everywhere by default. The plan below kept `gridmaster` on every team account
  as a compatibility marker; that would have left about sixty migrations'
  worth of policies open to anyone on the team until each was rewritten.
- **The catalogue is `packages/authz/src/platform-permissions.ts`**, and its test
  holds the approved split, role by role.
- **A route opens to a team member only through `requirePlatformPermission`**,
  which reads the live assignment. Such a route reads and writes through the
  service client, because row-level security refuses the caller.
- **The token carries `platform_staff_role`** for the proxy and for choosing what
  to draw. It grants nothing.
- **A team account belongs to no organization**, signs in only at the Gridmaster
  address, and can't delete itself. Changing a role ends its sessions.
- **Only the Owner may change a team account.** Support and Security can reset
  passwords, sign-in emails and two-factor for customers, so without this rule
  either could take over the Owner's account.
- **Looking at an organization is its own thing, not an impersonation.** The
  Owner and Support open the real app as a role or as one person for 30 minutes,
  with a reason (`organization_view_sessions`, migration 183). The session is
  tied to one sign-in. `refuseWhileViewing` in
  `apps/web/src/lib/organization-view-request.ts` refuses every request that
  isn't a read on the list in `organization-view-rules.ts`, so an endpoint added
  later is refused until it is listed. Row-level security refuses the viewer, so
  a view has no live updates, and the viewer's own shifts, alerts and
  organizations are empty in it. Billing never shows to Support.
- **The sample organization is a sandbox with no source** (migration 184). The
  Owner, Support, Operations and Engineering open it from the portal's account
  menu, as its Super Admin. It is made from built-in data in
  `features/test-sandbox/sample-organization-data.ts`; nothing is read from a
  real organization. It is the only organization a team account may be in, it
  ends with the sign-in or the role, and like every sandbox it sends no push or
  email. Inside it the token's team role counts for nothing.

### Administrators and succession (69f and 69g, migrations 185 and 186)

These replace the points above that they contradict.

- **Owners and Administrators are rows in `platform_leads`** (migration 190), which
  only the server reads; `is_platform_lead(id)` asks for either. Their token's
  `platform_role` still says `gridmaster`. The columns on `profiles` are a copy
  that migration 191 removes, and changing them is refused.
  Impersonation, policies and `is_gridmaster()` work for them unchanged; what
  stays with an Owner asks `is_platform_owner()` or an Owner-only permission.
- **`platform_rank` decides who may change whom**: 3 Owner, 2 Administrator,
  1 working role. The database functions and `canManageTeamMember` agree.
- **A person can hold several working roles**, one row each. `auth.access` lists
  what they hold, and `platform_staff_roles` carries it in the token.
- **Two-factor is required on every deployed version**
  (`lib/platform-two-factor.ts`): the server refuses the portal's requests and
  the page holds them on setup. Local and test servers don't ask.
- **`audit_log` and `role_change_log` are append-only for every API role.** The
  erasure and deletion functions run as the database owner and still work.
- **`refuseActionBurst` limits high-impact changes** to 20 an hour per person.
- **Alerts to Owners come from the audit writer**, so a recorded team change
  can't skip them. A team account has no phone app, so they are email and the
  bell.
- **Succession functions run for the server only.** A direct database call by a
  signed-in person would skip telling the Owners.
- **The Owners' daily reminder and Monday summary** ride on
  `/api/cron/prune-notifications`, before its switch.

## 1. Decision

DubGrid will replace the all-powerful Gridmaster authorization model with a
small set of platform roles. The founder's verified DubGrid account will be
the sole active **Platform Owner** at the first production cutover.

Gridmaster remains the name of the internal control-plane host and product
surface (`gridmaster.dubgrid.com` and `/gridmaster`). It is not an
organization role and it is not a customer-facing admin portal. The existing
`profiles.platform_role = 'gridmaster'` value becomes a temporary
platform-access compatibility marker, not sufficient authority for an action.

The target authorization question is:

```text
Does this active platform staff member hold the exact permission for this
operation, under the required assurance and scope?
```

It is no longer:

```text
Is this caller a Gridmaster?
```

## 2. Goals

- Keep platform authority separate from Organization roles and memberships.
- Make the founder the only Platform Owner at launch.
- Give future staff the least privilege needed for their job.
- Enforce authorization in the browser, API, database functions, and RLS.
- Preserve the existing Gridmaster host, audit trail, session revocation, MFA,
  CSRF, and service-role boundaries.
- Make platform-role changes immediately effective and auditable.
- Avoid a second frontend deployment or a second identity provider unless a
  later compliance or staffing need requires one.

## 3. Non-goals

- Changing customer roles: `super_admin`, `admin`, and `user` remain
  Organization-scoped and unchanged.
- Giving a customer Super Admin cross-Organization access.
- Rebuilding Stripe, Supabase, Sentry, Vercel, GitHub, or other specialist
  operations dashboards inside Gridmaster.
- Giving service-role credentials to a browser or mobile application.
- Silently mapping existing Gridmasters to a powerful new role.
- Publishing any Gridmaster capability in customer Mintlify documentation.

## 4. Starting point and constraints

Today the schema permits only `gridmaster` or `none` as `platform_role`.
`requireGridmasterSession` verifies that value in the signed-in token and
checks the live profile row. Database functions and RLS policies also use the
same coarse Gridmaster predicate. This is a legitimate security boundary, but
it gives every active Gridmaster the same platform-wide reach.

The replacement must preserve these existing controls:

- The Gridmaster host is separate from Organization subdomains.
- Gridmaster tokens are never trusted after a failed signature verification.
- Authenticated routes verify tokens and session revocation.
- Sensitive actions already require recent proof where applicable.
- Platform actions are already recorded in the platform audit log.
- Service-role clients are server-only and bypass RLS, so they require an
  explicit server-side permission check before any privileged query or write.

This is a cross-cutting security migration. A client-side navigation guard or
a change to the Gridmaster sidebar is never enough.

## 5. Target role model

Each platform staff account has exactly one active platform role in version 1.
One role per account is deliberate: it prevents permissions from accumulating
through incidental role combinations. A later, separately approved design may
add narrowly scoped exceptions if a demonstrated operating need cannot be met
by these roles.

| Role          | Intended holder                     | Scope                   | Primary capabilities                                                                                            | Explicit exclusions                                                                          |
| ------------- | ----------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `owner`       | Founder, one active account         | Entire platform         | Role governance, ownership transfer, emergency recovery, all platform actions                                   | Cannot be removed, demoted, or replaced by an ordinary role-management action                |
| `security`    | Security or incident-response staff | Identity and audit      | Audit/compliance review, session revocation, account recovery, MFA reset, security-event response               | Billing, Organization lifecycle, feature flags, platform-role changes                        |
| `operations`  | Operations staff                    | Tenant lifecycle        | Create, suspend, reactivate, and configure Organizations; manage operational setup and invitations              | Platform staff, billing, security controls, feature flags, customer impersonation by default |
| `support`     | Customer-support staff              | Scoped customer support | Find Organizations and people, inspect support-safe metadata, start an audited and time-bounded support session | Destructive tenant actions, billing, role management, unrestricted data export               |
| `billing`     | Finance or revenue operations       | Commercial data         | Subscription state, invoices, billing actions, Stripe reconciliation                                            | Customer schedules, people records, support sessions, platform staff                         |
| `engineering` | Engineering and reliability staff   | Operational reliability | Feature flags, integration health, jobs and webhook diagnostics, controlled retries                             | Customer impersonation, billing actions, platform staff, unrestricted customer data          |

### 5.1 Owner invariants

The system must enforce all of these invariants in the database, not only in
the UI:

1. There is exactly one active `owner` assignment after bootstrap.
2. Only the active Owner can create, revoke, or change a platform-role
   assignment.
3. No normal role-management request can demote, deactivate, or revoke the
   last active Owner.
4. Ownership transfer is a two-step, audited operation. The current Owner
   nominates a verified existing account, re-authenticates, and confirms the
   transfer. The nominee must accept with fresh proof before the former Owner
   is downgraded or revoked.
5. Emergency database recovery is an exceptional runbook action, requires
   dual evidence in the audit log, and is not exposed as an ordinary console
   button.

### 5.2 Initial permission catalogue

Role labels are not checked throughout the product. Code checks permission
keys owned by one central, reviewed catalogue. The initial catalogue is:

| Permission                       | Owner | Security | Operations | Support | Billing | Engineering |
| -------------------------------- | :---: | :------: | :--------: | :-----: | :-----: | :---------: |
| `platform.roles.manage`          |  Yes  |    No    |     No     |   No    |   No    |     No      |
| `platform.ownership.transfer`    |  Yes  |    No    |     No     |   No    |   No    |     No      |
| `platform.audit.read`            |  Yes  |   Yes    |     No     |   No    |   No    |     No      |
| `platform.security.manage`       |  Yes  |   Yes    |     No     |   No    |   No    |     No      |
| `platform.organizations.read`    |  Yes  |    No    |    Yes     | Limited |   No    |   Limited   |
| `platform.organizations.manage`  |  Yes  |    No    |    Yes     |   No    |   No    |     No      |
| `platform.organizations.delete`  |  Yes  |    No    |     No     |   No    |   No    |     No      |
| `platform.support.session.start` |  Yes  |    No    |     No     |   Yes   |   No    |     No      |
| `platform.billing.read`          |  Yes  |    No    |     No     |   No    |   Yes   |     No      |
| `platform.billing.manage`        |  Yes  |    No    |     No     |   No    |   Yes   |     No      |
| `platform.flags.manage`          |  Yes  |    No    |     No     |   No    |   No    |     Yes     |
| `platform.operations.read`       |  Yes  |   Yes    |  Limited   |   No    |   No    |     Yes     |
| `platform.operations.manage`     |  Yes  |    No    |     No     |   No    |   No    |     Yes     |

"Limited" is not an implementation shortcut. It means an explicit
field-level, query-level, and route-level contract defined before the role is
enabled. For example, Support may discover an account and its Organization but
does not receive a generic cross-tenant table-read permission.

## 6. Authorization architecture

### 6.1 Source of truth

Add an append-only assignment history table, with one active assignment per
account:

```text
platform_role_assignments
  id UUID primary key
  user_id UUID references profiles(id)
  role platform_staff_role
  assigned_by UUID references profiles(id)
  assigned_at timestamptz
  assignment_reason text
  revoked_by UUID references profiles(id), nullable
  revoked_at timestamptz, nullable
  revocation_reason text, nullable
```

Database constraints and indexes must provide:

- one active assignment per `user_id`;
- one active `owner` assignment globally;
- immutable assignment provenance after creation;
- no direct access to the table by `anon` or `authenticated` callers;
- all assignment writes through audited, `SECURITY DEFINER` routines called by
  server routes after their own permission and assurance checks.

The existing `profiles.platform_role` remains in the first release only to
identify a platform-capable account for host routing and backwards-compatible
session handling. The new assignment is authoritative for every permission.

### 6.2 Permission evaluation

Implement the role-to-permission map once in platform-neutral TypeScript for
web server code and tests. Implement its equivalent in narrowly scoped SQL for
RLS and database functions. The two maps must be pinned by a contract test so
they cannot drift.

The server helper has this shape:

```text
requirePlatformPermission(request, permission, options)
  1. Verify the access token and reject revoked, deactivated, or deleted accounts.
  2. Enforce MFA policy and, when required, fresh proof.
  3. Read the live active platform-role assignment.
  4. Resolve its permission set.
  5. Reject unless the exact permission and requested scope are allowed.
  6. Return the verified actor and assignment for audit attribution.
```

The JWT may carry a platform-access marker and assignment version to support
edge routing and efficient UI initialization. It is not the final permission
decision. The server and database read the active assignment so revocation and
role changes take effect without waiting for JWT expiry. Role changes also
revoke every active session for the affected account.

### 6.3 Database and RLS enforcement

Create private SQL helpers such as:

```text
has_platform_permission(permission_key text)
has_platform_fresh_proof(permission_key text)
```

They resolve `auth.uid()` against the active assignment, account state, and
the centrally defined role mapping. They must use a fixed `search_path`, have
minimal grants, and never accept a user ID supplied by the caller.

Every policy, function, and view currently relying on a generic Gridmaster
check must be inventoried and replaced by the narrowest applicable permission.
The inventory includes the following classes:

- Gridmaster API routes and their server helpers;
- Gridmaster console queries and mutations;
- all RLS policies that use `is_gridmaster()` or `platform_role = 'gridmaster'`;
- `SECURITY DEFINER` functions that authorize Gridmaster callers;
- custom JWT claim generation and edge/proxy access checks;
- impersonation, account recovery, invitations, Organization lifecycle,
  billing, feature-flag, audit, compliance, job, and webhook paths;
- tests, fixtures, seed data, documentation, and static guard inventories.

For any action performed through the service client, RLS cannot protect the
operation. The route must call `requirePlatformPermission` before constructing
or using that client. This rule is enforced with focused route tests and a
static inventory of privileged entry points.

### 6.4 Support sessions and impersonation

Impersonation becomes a controlled support session, never a role-equivalent
shortcut around authorization:

- Only `platform.support.session.start` can create a session.
- The requester supplies a ticket or incident reference and a free-text reason.
- The session names the Organization, target account, actor, permitted mode,
  expiry, and correlation ID.
- Default mode is read-only. Any write-capable support session requires a
  separate, explicit Owner-approved policy decision and fresh proof.
- The session is short-lived, visibly marked in the customer UI, ends on
  expiry/logout, and is written to the platform audit trail.
- The target customer receives the existing appropriate notification policy.
- A support session confers only the target's customer authority. It never
  grants platform permissions or broader tenant access.

## 7. Console and route mapping

The Gridmaster UI must resolve a permission set and render only authorized
navigation. Hiding an item improves safety and clarity, but every underlying
API route remains independently protected.

| Existing console area                                   | Required permission                                       | Notes                                                                              |
| ------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Dashboard and tenant directory                          | `platform.organizations.read`                             | Support gets the approved limited projection only                                  |
| Organization create, suspend, reactivate, configuration | `platform.organizations.manage`                           | Deletion is separate and Owner-only                                                |
| Organization delete                                     | `platform.organizations.delete`                           | Fresh proof, explicit confirmation, immutable audit event                          |
| All users and people detail                             | `platform.organizations.read`                             | Field projection differs by role; no generic support export                        |
| Support session / impersonation history                 | `platform.support.session.start`                          | Start requires reason, scope, expiry, and fresh proof                              |
| Billing                                                 | `platform.billing.read` or `platform.billing.manage`      | Mutations require fresh proof and Stripe idempotency protection                    |
| Compliance and audit log                                | `platform.audit.read`                                     | Security and Owner only in v1                                                      |
| Security and sessions                                   | `platform.security.manage`                                | Fresh proof required for account-impacting actions                                 |
| Feature flags                                           | `platform.flags.manage`                                   | Every write requires fresh proof, target/rollout visibility, and audit attribution |
| Integration, jobs, and webhook diagnostics              | `platform.operations.read` / `platform.operations.manage` | Retry and replay actions require fresh proof and idempotency controls              |
| Platform accounts and role assignment                   | `platform.roles.manage`                                   | Owner only                                                                         |
| Ownership transfer                                      | `platform.ownership.transfer`                             | Owner only; two-party confirmation                                                 |

The platform account screen must never offer a role assignment that the
current actor cannot make. Customer-facing People and Settings screens must
never render platform roles as Organization-role options.

## 8. Migration and rollout plan

### Phase 0: preflight and explicit owner bootstrap input

No database or account mutation occurs in this phase.

1. Produce a read-only inventory of active Gridmaster accounts, their account
   state, MFA state, sessions, and current Organization association.
2. Resolve the founder's intended Owner account to one verified Supabase Auth
   UUID through an authenticated session or a controlled account lookup. Do
   not infer it from a display name and do not place the email or UUID in
   source code.
3. Record a human-reviewed disposition for every other active Gridmaster:
   assign one proposed new role or revoke platform access. There is no default
   role and no implicit carry-over.
4. Review the full authorization inventory and classify every entry point by
   the permission it requires, its data scope, and whether it needs fresh
   proof.
5. Take the standard production backup and rehearse against an isolated
   production-shaped scratch database before any production change.

### Phase 1: authorization foundation

1. Add the role enum, assignment table, constraints, audit event vocabulary,
   private SQL permission helpers, grants, and checksums in forward
   migrations at the next available sequence number.
2. Add the central TypeScript role/permission catalogue and parity tests with
   the SQL map.
3. Add `requirePlatformPermission` beside the existing authenticated and
   sensitive-action helpers. It performs live assignment, account-state, MFA,
   and session-revocation checks.
4. Add protected Owner bootstrap and role-assignment routines. They require a
   verified target account and write immutable audit entries.
5. Seed only local test fixtures. Production bootstrapping receives the
   verified Owner UUID as a controlled runtime input, never as a fixture or a
   migration literal.

### Phase 2: narrow every authorization boundary

1. Replace generic Gridmaster checks in server routes with exact permission
   checks, beginning with platform-account, security, billing, feature-flag,
   Organization-lifecycle, and impersonation mutations.
2. Replace RLS and SQL-function Gridmaster bypasses with the narrowest SQL
   permission helper. Do not leave an `is_gridmaster()` escape hatch for a
   role that should not have the action.
3. Use user-scoped clients where RLS is expected to decide access. For a
   service-client route, authorize before the client is created and test that
   a caller without the permission makes no privileged query or write.
4. Preserve fresh-proof rules for all grants, destructive changes, billing
   mutations, security actions, feature-flag writes, job retries, support
   sessions, and ownership transfer.
5. Add a static inventory test that fails when a new platform route or SQL
   entry point uses the retired generic guard without an approved migration
   exemption.

### Phase 3: Gridmaster console and support-session UX

1. Load the current actor's platform role and permission projection after
   authenticated entry to the Gridmaster host.
2. Gate every sidebar group, route, action control, search result field, and
   empty state by the permission map.
3. Implement or tighten the support-session form: ticket/reference, reason,
   target, scope, expiry, step-up prompt, visible active-session banner, and
   close action.
4. Make the audit UI show the assigned role, permission used, assurance state,
   target scope, and correlation ID for platform actions.
5. Ensure unavailable areas return a safe 403 or route-level not-found state,
   rather than leaking tenant data in preloaded queries.

### Phase 4: cutover and legacy retirement

1. In one controlled release transaction, bootstrap the verified Owner and
   apply the reviewed disposition for every existing Gridmaster account.
2. Revoke sessions for accounts whose platform access changes. Require the
   Owner to sign in again and complete MFA before exercising the new console.
3. Run the production verification checklist below.
4. After all routes, functions, and RLS policies use platform permissions,
   remove the legacy universal authorization path. Retain the legacy
   `profiles.platform_role` marker only while required for safe host routing;
   plan its rename or removal in a separate, compatibility-reviewed change.

No phase authorizes production execution, deployment, or account mutation by
itself. Each needs its own reviewed feature specification and explicit release
approval.

## 9. Test and verification strategy

### Automated tests

- Unit tests for the central role/permission map, including every denial.
- Route tests for every Gridmaster endpoint: no session, non-platform account,
  wrong platform role, deactivated account, revoked session, stale proof,
  allowed role, and Owner.
- Live SQL integration tests using simulated JWTs. Prove that a role cannot
  bypass its denied operation through PostgREST or a callable function.
- RLS inventory tests: every former Gridmaster policy/function is assigned an
  exact platform permission or explicitly removed.
- Service-client tests: denied callers do not reach a privileged query.
- JWT-hook tests for platform routing and immediate revocation behavior.
- Support-session tests for reason, scope, expiry, notification, audit record,
  read-only default, and teardown.
- Ownership-transfer tests for uniqueness, two-party confirmation, session
  revocation, failed nominee acceptance, and last-Owner protection.
- Full project type check, tests, migration checksum validation, build, and
  relevant Playwright coverage.

### Manual qualification

Use six dedicated, non-production accounts, one for each role. Verify, at
minimum:

1. A Support user cannot view Billing, Security, Feature Flags, platform
   accounts, or an unrestricted Organization export.
2. An Operations user can perform approved tenant lifecycle work but cannot
   start a support session, change billing, or assign platform roles.
3. A Billing user cannot discover schedule or people data beyond the billing
   contract.
4. An Engineering user can manage approved flags and diagnostics but cannot
   impersonate or access account management.
5. A Security user can revoke a session and review audit evidence but cannot
   change a subscription or Organization lifecycle.
6. The Owner can perform the intended governance actions, and every action
   leaves an auditable record.
7. A removed role loses access in an already-open browser session after
   session revocation and cannot call the API or data API with the old token.

### Production release gate

Before release, require:

- forward migration ledger, checksums, backup, and scratch rehearsal evidence;
- a reviewed mapping for every legacy Gridmaster account;
- verification that the selected Owner UUID is active, MFA-capable, and not a
  customer Organization membership;
- all authorization, RLS, migration, type-check, test, build, and relevant
  browser checks green;
- a rollback procedure that restores the previous authorization code only when
  the database compatibility contract permits it. Never roll back a migration
  by editing or deleting an applied migration;
- explicit release authorization from the Owner.

## 10. Risks and mitigations

| Risk                                                      | Mitigation                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| A role is enforced in the UI but not an API or RLS policy | Route, SQL, and static-inventory tests make all three layers mandatory                                 |
| A service-role route bypasses the new model               | Permission check before service-client use, plus a test that denial prevents the query                 |
| A legacy Gridmaster check remains broad                   | Inventory every use, fail CI on unclassified generic guards, and remove compatibility only after audit |
| Owner lockout                                             | One-owner invariant, two-party transfer, documented emergency recovery, and no self-demotion path      |
| Incorrectly granting an existing Gridmaster               | No automatic mapping. Every account needs a named, reviewed disposition                                |
| Stale tokens retain authority                             | Live database assignment checks plus forced session revocation on role changes                         |
| Support role becomes a backdoor to tenant data            | Scoped, reasoned, expiring support sessions; default read-only; no generic cross-tenant select         |
| Role combinations increase privilege unexpectedly         | One active role per account in v1                                                                      |
| Role map drifts between TypeScript and SQL                | Shared catalogue contract and SQL parity tests                                                         |

## 11. Delivery breakdown

This work should be implemented as separate reviewed features, not one large
change:

1. **Platform authorization foundation**: schema, bootstrap mechanics,
   permission catalogue, server helper, SQL helpers, audit vocabulary, and
   tests.
2. **Platform route and RLS migration**: exact permission checks across every
   API, database function, service-client entry point, and policy.
3. **Gridmaster console roles**: permission-scoped navigation, projections,
   action controls, and error states.
4. **Support-session hardening**: scope, reason, read-only contract, expiry,
   notification, and audit experience.
5. **Owner cutover and legacy retirement**: reviewed account mapping, session
   revocation, production rehearsal, qualification, and removal of the
   universal compatibility path.

Each feature must have its own active Blueprint specification, isolated
worktree, migration review, verification evidence, and explicit completion
approval. The currently active schedule-notes fix remains unrelated and must
finish or be explicitly handed off before any of these features starts.

## 12. Decisions required before implementation

The following inputs are intentionally deferred until implementation preflight:

1. The verified Supabase Auth UUID of the founder account to bootstrap as
   Platform Owner.
2. The reviewed disposition of every existing active Gridmaster account.
3. The exact limited data projection available to Support and Engineering.
4. Whether Support can ever use write-capable sessions. The default in this
   plan is no.
5. Which billing mutations may run in Gridmaster versus requiring the Stripe
   Dashboard.
6. Whether engineering feature-flag writes require a second approver in
   addition to fresh proof.

Until those decisions are supplied and the migration is reviewed, the existing
Gridmaster model remains the live authorization behavior.
