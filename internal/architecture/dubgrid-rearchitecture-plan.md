# DubGrid rearchitecture plan

**Status:** Parked pending funding, except platform-role separation

**Decision owner:** Founder and initial Platform Owner

**Audience:** Internal product, engineering, security, and operations teams.
This is not customer documentation.

**Implementation boundary:** The wider rearchitecture remains intentionally
deferred. Only platform-role separation is approved as the first rearchitecture
priority. It does not authorize architecture, deployment, database, or
production changes beyond that workstream until funding and an explicit restart
decision.

## 1. Executive decision

Reimagine DubGrid as four independently deployable products sharing one
platform, rather than one customer application with a privileged internal
area:

1. **Customer Web**: the multi-tenant scheduling product used by care
   facilities.
2. **Operations Console**: a separately deployed internal control plane for
   DubGrid staff. It replaces the current Gridmaster portal as the long-term
   operations surface.
3. **API**: a server-only application boundary used by Customer Web, Mobile,
   and Operations Console.
4. **Worker**: durable background processing for jobs, webhooks, scheduled
   work, and delivery retries.

The mobile app remains a fifth client of the API, not a data-table client.
Marketing may remain with Customer Web initially and become its own deployment
only when its release cadence or content ownership warrants that split.

This is a **strangler migration**, not a rewrite. Current customer workflows,
tenant isolation, scheduling, billing, and mobile behavior continue to work
throughout. New architecture is introduced beside them, moved capability by
capability, and the legacy Gridmaster area is removed only after parity and
security qualification.

## 2. Why change the current shape

The current monorepo is a strong product foundation: web and mobile share
contracts and domain logic, mobile already uses HTTP for application data, and
Supabase provides authentication, Postgres, Realtime, and RLS. But `apps/web`
currently combines customer UI, the Gridmaster internal console, most API route
handlers, and many privileged service-client operations.

That shape creates four long-term problems:

- Customer and internal operations code ship together and share one runtime
  blast radius.
- A generic `gridmaster` platform flag is broader than a real operations team
  needs.
- The customer web client has more direct data-access responsibility than the
  mobile client, making one consistent server authorization boundary harder.
- Jobs, billing, webhooks, audit operations, and support workflows are spread
  across route handlers, crons, and external dashboards rather than having a
  deliberate operational model.

The target preserves the good parts: the TypeScript monorepo, Supabase,
Postgres RLS, shared domain packages, Next.js, Expo, and specialist vendor
dashboards. It separates trust boundaries, deployment concerns, and ownership.

## 3. Product model

```text
                                     ┌──────────────────────┐
                                     │  www.dubgrid.com     │
                                     │  Marketing, optional │
                                     └──────────────────────┘

┌────────────────────────────────┐                ┌──────────────────────────────┐
│ Customer Web                   │                │ Operations Console           │
│ acme.dubgrid.com               │                │ ops.dubgrid.com              │
│ Staff, Admin, Super Admin      │                │ DubGrid staff only           │
└──────────────┬─────────────────┘                └──────────────┬───────────────┘
               │                                                   │
               │ HTTPS                                             │ HTTPS
               ▼                                                   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ API: api.dubgrid.com                                                         │
│ Authenticated customer API  |  Platform operations API  |  Webhook ingress   │
│ Tenant context              |  Platform permissions     |  Idempotency       │
│ Application use cases       |  Audit attribution        |  Outbox dispatch   │
└─────────────────────────────┬───────────────────────────────────────────────┘
                              │
          ┌───────────────────┼───────────────────┐
          ▼                   ▼                   ▼
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────────────────────┐
│ Supabase Auth    │ │ PostgreSQL + RLS │ │ Worker                            │
│ customer + staff │ │ tenant + platform│ │ jobs, retries, delivery, crons   │
└──────────────────┘ └──────────────────┘ └──────────────────────────────────┘
          ▲                                                   ▲
          │                                                   │
┌─────────┴──────────────┐                       ┌────────────┴─────────────────┐
│ Expo Mobile            │                       │ External systems             │
│ API + Auth + Realtime  │                       │ Stripe, Resend, Sentry,      │
└────────────────────────┘                       │ PostHog, Vercel, GitHub      │
                                                 └──────────────────────────────┘
```

### 3.1 Product boundaries

| Product            | Audience             | Host                            | May access                                                     | Must never contain                                                        |
| ------------------ | -------------------- | ------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Customer Web       | Organization members | Current Organization subdomains | One Organization and the signed-in member's permissions        | Platform navigation, staff operations data, service-role credentials      |
| Mobile             | Organization members | Native app                      | Versioned API, Supabase Auth, scoped Realtime                  | Table CRUD, platform access, internal operations UI                       |
| Operations Console | DubGrid staff        | `ops.dubgrid.com`               | Platform API and authorized cross-tenant projections           | Customer bundle, direct browser access to privileged database credentials |
| API                | Server runtime only  | `api.dubgrid.com`               | User-scoped and privileged database access after authorization | Customer UI, staff UI, vendor dashboard replacement                       |
| Worker             | Server runtime only  | No public UI                    | Job queue, outbox, narrow service integrations                 | Interactive customer or operations authorization                          |

The initial DNS cutover does not require changing customer Organization
subdomains. Existing `acme.dubgrid.com`-style routes remain valid. The new
Operations Console uses `ops.dubgrid.com`; `gridmaster.dubgrid.com` can be a
temporary authenticated redirect while existing staff and links move.

## 4. Core architecture decisions

### 4.1 Separate deployments, shared monorepo

Use separate deployable applications and separate deployment projects while
keeping one monorepo. This gives independent rollout, rollback, access control,
runtime configuration, and observability without duplicating contracts or
domain rules.

Target workspace shape:

```text
apps/
  customer-web/       Customer Next.js application
  operations-console/ Internal Next.js application
  api/                Server-only HTTP API and webhook ingress
  worker/             Background jobs and retry consumers
  mobile/             Existing Expo application
  marketing/          Optional later split

packages/
  domain/             Existing business concepts and pure rules
  tenant-authz/       Customer Organization roles and permissions
  platform-authz/     Platform roles and permissions
  contracts/          Public API request and response schemas
  application/        Use cases, transaction boundaries, and ports
  data-access/        Server-only repositories and database mappings
  observability/      Audit event and tracing contracts
  schedule-core/      Existing scheduling calculations
  realtime-core/      Existing scoped realtime primitives
```

Existing packages should be moved incrementally. The current `@dubgrid/authz`
may first expose separate tenant and platform modules before being renamed or
split. No broad import-path churn happens before the API contract and tests
exist.

### 4.2 One API boundary for application data

Customer Web and Mobile move to the same versioned API contracts. Browser
clients do not issue application table CRUD requests directly to Supabase.
Supabase Auth and carefully scoped Realtime subscriptions remain valid client
uses.

This aligns Customer Web with the safer mobile model already in place:

- The API derives tenant context from a verified identity and host, never from
  an untrusted `orgId` supplied in a request body.
- Customer authorization is checked in the API and RLS.
- Platform authorization is checked in the API and in narrow database helpers.
- A service-role client is used only inside server code after a specific
  permission check. It is never passed to Customer Web, Mobile, or Operations
  Console.
- Zod contracts become the exact API boundary shared by all clients.

Server Components may call application use cases directly when that is more
efficient, but they must use the same authenticated tenant-context and
authorization layer as HTTP handlers. They must not regain arbitrary direct
database access.

### 4.3 One database, explicit logical domains

Do not split the production database or create a second customer-data store in
the first architecture release. The operational cost and migration risk would
outweigh the isolation benefit today.

Instead, keep one Postgres cluster with explicit logical domains:

| Domain     | Responsibility                                                                                                      | Initial storage approach                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Tenant     | Organizations, memberships, employees, schedules, requests, settings, customer audit                                | Existing tenant tables and RLS policies remain in place        |
| Identity   | Auth identities, sessions, MFA, revocation, customer and staff account classification                               | Supabase Auth plus tightly controlled profile/session metadata |
| Platform   | Staff role assignments, support sessions, operational audit, feature-control metadata, tenant lifecycle projections | New platform-owned tables and views, introduced incrementally  |
| Commerce   | Stripe customer/subscription mirrors, billing events, entitlements                                                  | Existing tables plus immutable webhook/event records           |
| Operations | Job outbox, job attempts, webhook receipts, integration health snapshots                                            | New append-only operational records                            |

New platform tables should live in a clearly designated platform schema when
Supabase tooling and RLS exposure have been verified for that schema. Until
then, dedicated `platform_*` tables in the existing schema are acceptable.
Existing tenant tables are not physically moved merely for aesthetic symmetry.

### 4.4 Separate identity populations, not necessarily a second IdP

Customer identities and DubGrid staff identities are different populations:

- A customer identity has Organization memberships and tenant-scoped roles.
- A platform identity is a dedicated staff account with an active platform
  assignment, mandatory MFA, no ordinary Organization membership, and access
  only through the Operations Console.
- The founder's verified dedicated staff account is the initial sole Platform
  Owner.

Use the same Supabase Auth authority during the transition, with explicit
identity classification and different redirect, cookie, MFA, and authorization
policies. A separate identity provider or Supabase Auth project is deferred:
it adds issuer, session, RLS, recovery, and operational complexity without
providing proportional security before the platform team is large enough to
need it.

The platform-role model, Owner invariants, and role cutover are specified in
[Platform role separation plan](platform-role-separation.md). It is the first
approved rearchitecture workstream. Every other rearchitecture workstream is
parked pending funding.

### 4.5 Durable asynchronous work

Move retries and asynchronous side effects out of interactive route handlers.
The API writes an outbox record in the same transaction as the business change;
the Worker processes it idempotently and records each attempt.

Initial worker responsibilities:

- notification and email delivery retries;
- Stripe webhook processing and reconciliation;
- invitation expiry and trial lifecycle work;
- sandbox cleanup;
- scheduled reports and exports if introduced;
- integration polling, webhook replay, and health checks;
- audit/export generation when it is too large for an interactive request.

Cron endpoints may enqueue a job, but they should not own the business action
itself. Every job has an idempotency key, correlation ID, retry policy, dead
letter state, and visible operational status.

## 5. Customer product reimagination

### 5.1 Customer Web

Customer Web becomes an intentionally focused product for facility staff and
Organization administrators:

- Schedule, people, requests, reports, billing, settings, alerts, account, and
  Test Sandbox remain customer capabilities subject to tenant roles.
- The customer navigation never conditionally becomes an internal operations
  dashboard. Admin and Super Admin are still Organization roles.
- The dashboard distinguishes personal staff work from Organization management
  work without exposing platform health or cross-tenant metrics.
- All customer actions use the API's tenant context and explicit contracts.
- Customer release cadence is independent from internal operations changes.

No control-plane feature is implemented by adding a new customer role, a
hidden customer navigation item, or a generic permissions override.

### 5.2 Mobile

Mobile stays an API-first, customer-only client. It does not gain an
Operations Console mode, customer-table CRUD, billing administration,
full scheduling authoring, or platform support functions.

Its role in the rearchitecture is to become the reference for consistent API
contracts. Existing mobile API contracts are stabilized first, then Customer
Web adopts the same resource and error semantics incrementally.

### 5.3 Marketing

Marketing is intentionally not a blocker. Keep the current public landing
surface with Customer Web until content editing, experiments, performance, or
release ownership justify a standalone `apps/marketing` deployment. Marketing
must never share authenticated customer or platform code bundles.

## 6. Operations Console reimagination

Operations Console is a business control center, not an attempt to recreate
every infrastructure vendor dashboard. It presents DubGrid-specific decisions
and links out to specialist tools when raw infrastructure investigation is
needed.

### 6.1 Information architecture

```text
Operations
  Overview
  Organizations
    Organization detail: overview, access, support, billing, audit, integrations
  People and support
    Customer lookup, support sessions, invitations, account recovery
  Revenue
    Subscriptions, entitlements, billing exceptions
  Reliability
    Integrations, jobs, webhook receipts, service health
  Governance
    Audit, security events, platform staff, role assignments
  Controlled rollout
    Feature flags and rollout history
```

Every area has a platform permission, data projection, audit event vocabulary,
and retention policy before it is built. A screen is not created merely because
the underlying table exists.

### 6.2 Organization detail as the operational unit

An Organization detail view should answer the practical support question
without becoming a raw database browser:

- current lifecycle and billing state;
- authorized user and invitation summary;
- bounded operational configuration summary;
- support-session history and active session state;
- customer-visible audit/activity context where allowed;
- integration and delivery health relevant to that Organization;
- links to Stripe, Sentry, Supabase, Vercel, GitHub, Resend, or PostHog where
  the task requires their specialist view.

The view must disclose why an internal user can see each field and omit data
outside that user's platform-role projection.

### 6.3 Controlled support sessions

Replace any broad impersonation concept with a deliberate support-session
workflow:

1. A permitted staff member selects an Organization and target account.
2. They enter a ticket or incident reference and reason.
3. The API requires fresh proof and creates a scoped, expiring, audited
   session.
4. Customer Web opens with a prominent support-session state.
5. Default mode is read-only. Write mode requires a separately approved policy
   and a new confirmation.
6. Expiry, logout, or explicit end tears down the session and writes the final
   audit event.

The session grants only the selected customer's authority for the selected
scope. It never gives platform authority or a generic cross-tenant query.

### 6.4 Platform roles

Operations Console begins with these roles: Owner, Security, Operations,
Support, Billing, and Engineering. The founder is the only Owner at launch.
No role assignment is inferred from an old Gridmaster flag. The detailed
permission map and account-cutover safeguards are maintained in the linked
platform-role plan.

## 7. Data, authorization, and security model

### 7.1 Tenant access

Tenant isolation remains defense in depth:

1. Host and verified identity resolve a tenant context.
2. API use cases require tenant permissions.
3. User-scoped database access is protected by RLS.
4. Realtime channels use tenant-scoped names and authorization.
5. Audit records name the actor, Organization, target, and correlation ID.

A customer Super Admin remains unable to access another Organization.

### 7.2 Platform access

Platform access follows a different, explicit path:

1. Operations Console accepts only a verified dedicated platform identity.
2. The API reads the live, active platform-role assignment.
3. It evaluates the exact permission, scope, account state, session revocation,
   MFA state, and fresh-proof requirement.
4. Database helpers and RLS enforce the same permission for any direct data
   path.
5. Service-role use is permitted only after server authorization and has
   mandatory audit attribution.

Role changes revoke sessions immediately. UI visibility is never relied on as
authorization.

### 7.3 Auditing and eventing

Define one structured audit-event envelope across customer and platform work:

```text
event_id, occurred_at, actor_type, actor_id, actor_role,
organization_id, resource_type, resource_id, action,
permission_used, assurance_method, correlation_id,
request_id, before_summary, after_summary, reason, result
```

Sensitive values and secrets never enter the audit payload. Audit events are
append-only. Domain events that need an asynchronous side effect are written to
the transactional outbox alongside the audit entry.

### 7.4 Secrets and environments

- Customer Web receives only public configuration and customer-safe keys.
- Operations Console receives no customer-app browser secrets and no raw
  service-role credential in the browser.
- API and Worker hold the minimum server credentials needed for their job.
- Deployment projects use separate environment-variable sets, service
  identities, alert routing, and production access policies.
- Sensitive production operations require an Owner-approved runbook and avoid
  embedding identifiers or break-glass credentials in source control.

## 8. API and application-layer design

### 8.1 API families

| Family              | Base path        | Consumer                    | Authorization                                            |
| ------------------- | ---------------- | --------------------------- | -------------------------------------------------------- |
| Customer API        | `/v1/customer/*` | Customer Web and Mobile     | Tenant context plus Organization permission              |
| Platform API        | `/v1/platform/*` | Operations Console only     | Live platform permission plus scope and assurance        |
| Webhooks            | `/v1/webhooks/*` | Stripe and approved vendors | Signature verification, idempotency, narrow event schema |
| Internal worker API | Not public       | Worker only                 | Service identity and job ownership                       |

The external URL version may be introduced behind compatibility proxies while
the existing `/api/*` and `/api/mobile/v1/*` paths are migrated. Existing
clients are not broken by a path rename.

### 8.2 Application use cases

Extract business operations from route handlers into application use cases with
clear input, authorization context, transaction, audit, and outbox behavior.

```text
handler
  -> authenticate and build actor context
  -> validate contract
  -> authorize exact tenant or platform permission
  -> application use case
       -> repository transaction
       -> audit event
       -> transactional outbox record
  -> contract response
```

Examples include `publishSchedule`, `replaceInvitationAccess`,
`suspendOrganization`, `startSupportSession`, `reconcileSubscription`, and
`setFeatureFlag`. The same use case can be called from an HTTP handler, a
worker job, or an authenticated Server Component without duplicating business
rules.

### 8.3 Contracts and compatibility

- All public requests and responses have Zod schemas and stable error codes.
- Customer and platform contracts are separate packages or separate exports.
- Mobile keeps explicit backwards-compatible parsing windows during rollout.
- Any new mutation is idempotent where retry is possible.
- API deprecations are observable, documented internally, and removed only
  after client adoption evidence.

## 9. Reliability and observability model

### 9.1 Source of truth by concern

| Concern                    | System of record       | Operations Console responsibility                                            |
| -------------------------- | ---------------------- | ---------------------------------------------------------------------------- |
| Billing                    | Stripe                 | Show customer-relevant state and route to Stripe for forensic billing work   |
| Database and auth platform | Supabase               | Show product health signals and link to Supabase for database administration |
| Errors and traces          | Sentry                 | Summarize customer impact and link to Sentry                                 |
| Product analytics          | PostHog                | Link to analysis, do not reproduce its exploration UI                        |
| Deployments                | Vercel and GitHub      | Show release/version context and link to deployment and CI records           |
| Email delivery             | Resend                 | Show delivery outcome and link to provider detail when needed                |
| Jobs and webhooks          | DubGrid Worker records | Own queued, running, failed, retried, and dead-letter operational state      |

### 9.2 Health model

The Operations Console exposes a concise, actionable health model:

- API availability and error budget signals;
- queue depth, oldest job age, and failed/dead-letter jobs;
- webhook acceptance, processing lag, and replay state;
- email/push delivery failure rates;
- tenant suspension and billing exception counts;
- current feature-flag rollout status;
- deployment version and migration ledger state as read-only evidence.

It must not expose these surfaces to customer users. Health cards link to the
responsible operational tool or runbook; they do not pretend to replace it.

## 10. Deployment and network model

| Deployment         | Runtime access                                                                      | Credentials                             | Release cadence                      |
| ------------------ | ----------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------ |
| Customer Web       | Public customer domains                                                             | Public client configuration only        | Customer product cadence             |
| Operations Console | `ops.dubgrid.com`, staff identity and mandatory MFA; optional network access policy | Operations public configuration only    | Internal operations cadence          |
| API                | Public HTTPS endpoints with strict route policy                                     | Server-only data and vendor credentials | API cadence with compatibility gates |
| Worker             | No public UI                                                                        | Job and vendor credentials only         | Operational reliability cadence      |

Customer and Operations Console deploy independently. A control-plane defect
must not block a customer scheduling release, and a customer UI deployment must
not accidentally ship platform code or configuration.

Use separate deployment projects, environment sets, alert routing, preview
policy, and CI ownership. Keep one repository and shared package build to
prevent contract drift. Production network restrictions for `ops.dubgrid.com`
should be assessed after the initial separation; identity, MFA, server
authorization, and audit remain mandatory even if an additional network gate
is added.

## 11. Migration roadmap

### Phase A: architecture contract and inventory

**Outcome:** No behavior change. The team can prove what must move.

1. Create a machine-readable inventory of customer routes, platform routes,
   service-client entry points, direct browser table access, RLS bypasses,
   background work, webhooks, crons, and external integrations.
2. Classify each capability as Customer Web, Operations Console, API, Worker,
   or external vendor dashboard.
3. Define the target API contracts, error code policy, audit envelope,
   correlation IDs, and application-layer conventions.
4. Capture baseline performance, error, security, migration, browser, and
   mobile qualification evidence.
5. Freeze the current customer/platform role boundary while migration work is
   planned. Do not add new Gridmaster-only features to Customer Web.

### Phase B: platform identity and Operations Console foundation

**Outcome:** A separately deployed staff-only shell exists, but customer
behavior is unchanged.

1. Create `apps/operations-console` with its own deployment project, staff
   login flow, CSP/cookies, error reporting, and zero customer bundle imports.
2. Add platform identity classification, mandatory MFA, Platform Owner
   bootstrap, and platform role assignments.
3. Implement the platform permission catalogue and live authorization helper.
4. Move the operations overview and read-only Organization directory through
   the new Platform API. Keep the existing Gridmaster host as an authenticated
   redirect during transition.
5. Add audit, access-denial, and deployment-boundary tests before enabling any
   mutation.

### Phase C: platform operations migration

**Outcome:** All internal capabilities leave Customer Web and the generic
Gridmaster authorization model.

1. Move Organization lifecycle, platform account management, support sessions,
   audit, billing projection, feature flags, security, integration health, and
   job views into Operations Console.
2. Move each associated route into the Platform API and replace generic
   Gridmaster checks with platform permissions in routes, SQL functions, RLS,
   and service-client boundaries.
3. Introduce scoped support sessions and retire broad impersonation behavior.
4. Remove Gridmaster components, routes, bundles, and navigation from Customer
   Web only after functional parity and role-denial tests pass.

### Phase D: customer API convergence

**Outcome:** Customer Web and Mobile use the same application API model.

1. Extract existing route-handler logic into `packages/application` use cases
   and server repositories, beginning with read-only account and Organization
   bootstrap paths.
2. Migrate Customer Web resource by resource from direct table access to the
   Customer API. Start with low-risk reads, then mutations behind parity tests.
3. Stabilize mobile contracts on the same endpoints or compatibility adapters.
4. Preserve Realtime where it is valuable, with authorization and cache
   invalidation independent of direct table CRUD.
5. Remove browser table-data access only after every resource has equivalent
   API performance, error behavior, cache invalidation, and accessibility
   coverage.

### Phase E: worker and eventing foundation

**Outcome:** retries and side effects are durable and observable.

1. Add transactional outbox records and a Worker deployment.
2. Migrate webhook processing, email/push delivery, scheduled cleanup, trial
   tasks, and retryable integrations one at a time.
3. Add idempotency, dead-letter handling, operational dashboards, runbooks,
   alerts, and replay controls.
4. Make cron routes enqueue jobs instead of carrying unbounded work.

### Phase F: data and deployment hardening

**Outcome:** legacy paths are removed only after evidence proves the target.

1. Introduce platform-domain tables/views and retire legacy generic platform
   guards.
2. Remove unused customer web service-client entry points and direct table
   data access.
3. Replace compatibility redirects and deprecated API routes after adoption
   metrics show no clients remain.
4. Assess whether a separate staff identity authority, additional network
   access control, or physical database split is justified by team size,
   regulatory obligations, or threat model evidence.

### Phase G: optional marketing separation

**Outcome:** Marketing releases independently only if needed.

Move the public site to `apps/marketing` when content operations or performance
requirements justify it. This phase has no dependency on the security or
control-plane migration.

## 12. Delivery sequencing and gates

Each phase is a sequence of small Blueprint features. No phase starts by
overwriting the active schedule-notes fix, and no phase merges or deploys
without its own approval.

**Current priority:** Platform roles and identity are the only approved
rearchitecture workstream. It starts after the active schedule-notes fix is
completed or explicitly handed off. Operations Console separation, platform
capability migration, Customer API convergence, Worker/eventing, legacy
retirement, and marketing separation remain parked pending funding.

| Workstream                    | Earliest safe order                | Must prove before completion                                                                   |
| ----------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| Platform roles and identity   | First                              | Owner uniqueness, session revocation, RLS and route denial, audit trail                        |
| Operations Console foundation | After roles                        | Separate deployment, staff-only access, no customer bundle or direct privileged browser access |
| Platform capability migration | After console foundation           | Exact permission gates for every route, SQL path, and service-client use                       |
| Customer API convergence      | Can overlap after contracts settle | Customer behavior, mobile compatibility, performance, tenant isolation, Realtime parity        |
| Worker and outbox             | After audit/event contract         | Idempotency, retry, dead-letter, observability, safe replay                                    |
| Legacy retirement             | Last                               | No callers, no generic guards, migration ledger, browser/mobile/runtime evidence               |

The full verification gate for every implementation feature is proportionate to
the changed surface and includes applicable type checks, unit/integration
tests, migration checks, builds, route/RLS authorization tests, browser/mobile
qualification, and a scratch rehearsal for production schema changes. Passing
static tests does not waive runtime, tenant-isolation, or release evidence.

## 13. Critical risks and decisions

| Risk                                             | Decision or mitigation                                                                                                  |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Big-bang rewrite breaks scheduling               | Strangler migration with endpoint-by-endpoint parity and no customer-domain database move                               |
| Separate apps duplicate logic                    | One monorepo, shared contracts/domain/application packages, contract tests                                              |
| Operations Console is only cosmetically separate | Separate deployment, identity policy, API namespace, platform permissions, and server-side audit                        |
| Platform roles leave an RLS bypass               | Inventory every generic platform check and service-client path; test direct data API denial                             |
| Staff and customer accounts blur                 | Dedicated platform identity classification, mandatory MFA, no Organization membership for platform staff                |
| Support becomes a data-exfiltration channel      | Scoped, expiring, reasoned, audited support sessions; read-only by default                                              |
| Worker introduces duplicate effects              | Transactional outbox, idempotency keys, one responsible worker, retry/dead-letter evidence                              |
| Splitting deployments complicates releases       | Independent deploy projects but a single versioned contract and compatibility policy                                    |
| Vendor dashboards are rebuilt poorly             | Operations Console summarizes product impact and links to Stripe, Supabase, Sentry, PostHog, Vercel, GitHub, and Resend |
| Current work is disrupted                        | Architecture work begins only through dedicated specs after the active fix is handed off                                |

## 14. Required decisions before implementation

1. Provide the verified dedicated staff-account UUID to bootstrap as the sole
   Platform Owner. Do not put this identifier in source control.
2. Confirm which current Gridmaster accounts receive a named new role and
   which lose platform access at cutover.
3. Confirm the initial role set and the read-only support-session default.

All other decisions in this document, including Operations Console naming,
deployment separation, customer API convergence, Worker hosting, and marketing
separation, are deliberately parked pending funding.

## 15. Definition of success

DubGrid has reached the target when:

- customer users experience one focused, tenant-isolated scheduling product on
  web and mobile;
- customer roles never reveal internal operations surfaces or cross-tenant
  data;
- DubGrid staff use a separately deployed Operations Console with a dedicated
  platform identity and least-privilege platform role;
- every internal action is permission-scoped, assurance-aware, and auditable;
- Customer Web and Mobile use stable server-owned application contracts;
- asynchronous effects are durable, idempotent, observable, and recoverable;
- the Operations Console helps run DubGrid while specialist vendor dashboards
  remain the source for their own infrastructure detail;
- the former generic Gridmaster path is retired without breaking customer
  behavior, production security, or mobile compatibility.
