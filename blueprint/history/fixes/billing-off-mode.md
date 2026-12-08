# Fix: Gridmaster can turn billing off for the whole platform

**Type:** Fix
**Status:** complete
**Migration:** 162

### The problem

The owner is running DubGrid as a personal project, not a business, and wants billing off:
no charges, every organization open, and no billing anywhere in the product.
It has to be one switch in Gridmaster that turns back on later without
losing anything. No payment has ever been taken.

Nothing does that today:

- **The `stripe` platform flag** makes `/api/stripe/*` refuse
  (`apps/web/src/lib/stripe.ts:19`) and disables the Subscribe and Manage
  billing buttons. It leaves the Settings billing section, the header badge
  (`Header.tsx`, `HeaderBillingNotice`) and the trial welcome's "Set up
  billing" button in place, and organizations still lock. Its reader fails
  open, so a failed read means billing on.
- **Pausing an organization's billing** (migration 077; the
  `pause_billing` action in `api/gridmaster/subscription/route.ts`) keeps
  that organization open and stops its trial clock. It works one
  organization at a time, refuses an organization that is already locked,
  and hides no UI.
- **Locks don't depend on Stripe.** `evaluateOrganizationBillingAccess`
  (`packages/domain/src/billing.ts:92`) locks on trial end plus grace,
  `trial_expired`, `canceled`, `unpaid`, `incomplete_expired` and payment
  grace. `proxy.ts`, `api/shared/permissions.ts`, `api/employees/shared.ts`,
  `api/organization/access-status` and the onboarding gate enforce it, and the
  mobile API uses the same function.

### The fix

Add a platform-wide billing-off mode, stored with the billing policy
Gridmaster already edits (`platform_billing_settings`, migration 076).
While it's on:

- The shared access check returns a `billing_off` state that never locks.
  Only a suspension still closes an organization.
- Trial and grace days stop counting. Turning billing back on gives running
  trials back the time it was off, by the rule a per-organization resume
  already uses (`resumedTrialEndsAt`).
- Customers see no billing:
  - no Settings billing section;
  - no header badge;
  - no trial welcome or its email;
  - no billing alerts or daily trial emails.

  Checkout and the billing portal refuse.

- Gridmaster keeps its billing tools, under a banner that says billing has
  been off since a given date.

Turning billing off is refused while any organization has a live Stripe
subscription that isn't paused. Gridmaster lists those organizations, and the
owner pauses or cancels each one first. The switch never bulk-edits Stripe.

It must not break:

- **Suspension** still closes an organization while billing is off.
- **Billing on behaves exactly as today.** With `billing_off_since` empty,
  every existing billing test passes unchanged.
- **The billing policy fails closed for day counts**
  (`getPlatformBillingPolicy`, `apps/web/src/lib/billing-policy.ts:82`). A
  failed read must not flip billing back on: keep the last policy read in
  this process when there is one.
- **Per-organization pause and resume** keep their meaning. An organization
  paused before billing was turned off keeps its own pause date when billing
  is turned back on.
- **Stripe webhooks** keep processing, so Stripe and the database stay in
  step while billing is off.
- **The effective (sandbox-aware) organization** scopes everything, as
  today.

### Build steps

- [x] **1. Store the switch.** Migration 162 adds the column
      `billing_off_since` (`TIMESTAMPTZ`) to `platform_billing_settings`;
      empty means billing is on.
      Lock its checksum. `readPlatformPolicy` returns it as
      `billingOffSince`, and a failed read reuses the last policy this
      process read before falling back to the defaults.
      _Done when_ `npm run db:migrations:check` passes and the
      `billing-policy` tests cover the new field and the failed-read reuse.
- [x] **2. The access check opens everything while billing is off.**
      `evaluateOrganizationBillingAccess` takes `billingOffSince`. When it is
      set, it returns state `billing_off` with `isLocked: false` and
      `shouldNotifyAdmins: false`, after the suspension check and before
      every billing lock. The trial-pending gate is lifted too. The display
      helpers in `billing.ts` learn the new state.
      _Done when_ domain tests show `suspended` still closes and
      `trial_expired`, `canceled`, `unpaid`, an expired payment grace, trial
      end plus grace, and `trial_pending` are all open while billing is off.
- [x] **3. The Gridmaster switch.** On the platform billing policy
      (`BillingPolicyCards`, `/api/gridmaster/billing-policy`), a "Billing"
      control turns billing off or on, with a confirmation that says what
      changes, a required reason and an audit entry
      (`billing.platform_off`, `billing.platform_on`). Turning off is refused,
      with the list, while any organization bills through a live Stripe
      subscription that isn't paused. Turning on shifts `trial_ends_at` with
      `resumedTrialEndsAt`, using `billing_off_since` as the pause date, for
      every trialing organization that isn't paused on its own; then it
      clears `billing_off_since` and invalidates the policy and organization
      billing caches. Gridmaster's billing views show "Billing has been off
      since" the date while it is off.
      _Done when_ route tests cover off, on with the trial shift, the
      refusal with a live subscription, a self-paused organization left
      alone, and a non-Gridmaster refused.
- [x] **4. No billing for customers while it's off.** The Settings
      `org-billing` item and section are hidden, and a direct
      `?section=org-billing` link opens the default section.
      `describeHeaderBillingNotice` (`features/billing/trial-status.ts`)
      returns nothing for `billing_off`. The trial welcome modal and
      `/api/trial-welcome` do nothing, billing notification events are not
      created, and the `trial-expiry` cron returns early. `/billing-required`
      redirects into the app, and `create-checkout`, `billing-portal` and
      `checkout-complete` answer 503.
      _Done when_ tests cover each one, and the same views with billing on
      are unchanged.
- [x] **5. Qualification.** On the local stack, as a Gridmaster and as a
      Super Admin of a trial-expired organization, turn billing off and on.
      _Done when_ screenshots show the organization open, with no billing
      section, header badge or welcome while billing is off. Turning it back
      on shows the trial with its days restored. The mobile app opens the
      same organization with no locked screen. Public docs pages whose
      evidence changed are re-checked and re-fingerprinted.

### Verify

- `npm run type-check`, `npm run lint`, `npm run test:web` and
  `npm run test:mobile` pass. `npm run db:migrations:check` and
  `npm run docs:check` pass.
- With billing off:
  - a trial-expired organization opens on web and mobile;
  - its Super Admin finds no billing link anywhere;
  - `/api/stripe/create-checkout` answers 503.
- With billing back on, the same organization shows its trial with the off
  time given back. If it had already expired before billing was turned off,
  it is locked again, as it was.

### Owner steps outside the code

- In production, this migration has to be applied before the release that
  reads it. Check the ledger with `npm run db:migrations:inspect`.
- In the Stripe dashboard, confirm there are no live subscriptions or
  payment links. Keep the webhook endpoint enabled, and don't close the
  account.

### Out of scope

- Removing Stripe code, keys or the `stripe` flag.
- Pausing or cancelling Stripe subscriptions from the switch.
- Billing wording in the public docs and legal pages, unless step 5 finds
  one that would be wrong while billing is off.
- The mobile app beyond confirming it opens. It has no billing screens
  except the locked screen.

### What shipped

- Migration 162 adds `billing_off_since` and `set_platform_billing_off`, which
  turns billing off or on in one transaction: off is refused while an
  organization pays through a live, unpaused Stripe subscription; on gives
  every trial still counting (trial or grace) the time it was off, and leaves
  an organization paused on its own alone.
- The switch rides on the platform billing policy, so every access check (the
  proxy, routes, the mobile API) opens organizations with no further change.
  A failed policy read keeps the last policy read.
- Installed mobile apps don't know `billing_off`; the org-status route sends
  `active` for it.
- Gridmaster > Billing has a Billing card to turn it off or on with a reason;
  the per-organization Billing tab reads "Open while billing is off".
- `docs/reference/billing.mdx` says what customers see while billing is off.
