# Recovering Owner access

Use this when nobody can sign in to Gridmaster as an Owner. Try the steps in
order: each one needs more trust than the one before it.

## 1. Another Owner

Any Owner can open **Team**, choose the person, and use **Send password reset**,
**Reset two-factor** or **Reactivate**. Confirm by phone or in person that they
asked for it. This is the ordinary route, and the reason to have two Owners.

## 2. The successor

An Owner names one Administrator as the successor on **Team**. The successor
opens **Team** and chooses **Ask to become an Owner**. Every Owner gets an alert
and an email at once and again each day, and any of them can refuse. After seven
days without a refusal, the successor chooses **Become an Owner** and signs in
again. Existing Owners keep their access.

Deactivating the successor, or taking the Administrator role away, ends the
arrangement. If that happens while no Owner can be reached, use step 3.

## 3. The database

Someone with access to the Supabase project can restore an Owner directly. This
skips every protection above, so two people should agree on it, and the reason
goes in the entry the last statement writes.

Open the SQL editor of the production project (`xpoylacxkbphnudsupuu`). Replace
the email and the reason, and run the whole block at once. It stops without
changing anything if the email doesn't match exactly one account.

To let an **existing Owner** back in when they lost their two-factor device:

```sql
DO $$
DECLARE
  v_email TEXT := 'owner@example.com';
  v_reason TEXT := 'Lost phone, confirmed in person';
  v_user UUID;
BEGIN
  SELECT u.id INTO STRICT v_user
    FROM auth.users u JOIN public.platform_leads l ON l.user_id = u.id
   WHERE lower(u.email) = lower(v_email) AND l.role = 'owner';
  DELETE FROM auth.mfa_factors WHERE user_id = v_user;
  DELETE FROM auth.sessions WHERE user_id = v_user;
  UPDATE public.profiles
     SET deactivated_at = NULL, deactivated_by = NULL, updated_at = now()
   WHERE id = v_user;
  INSERT INTO public.audit_log (org_id, actor_id, actor_email, action, resource_type, resource_id, details)
  VALUES (NULL, NULL, 'Supabase SQL editor', 'user.mfa_reset', 'user', v_user::TEXT,
          jsonb_build_object('targetUserId', v_user, 'targetEmail', v_email, 'reason', v_reason));
END;
$$;
```

They sign in with their password and set up two-factor again. If they lost the
password as well, they use **Forgot password** on the sign-in page first.

To make an **Administrator an Owner** when no Owner is coming back:

```sql
DO $$
DECLARE
  v_email TEXT := 'administrator@example.com';
  v_reason TEXT := 'Owner unreachable, agreed with ...';
  v_user UUID;
BEGIN
  SELECT u.id INTO STRICT v_user
    FROM auth.users u JOIN public.platform_leads l ON l.user_id = u.id
   WHERE lower(u.email) = lower(v_email);
  UPDATE public.platform_leads SET role = 'owner', granted_at = now() WHERE user_id = v_user;
  UPDATE public.profiles
     SET deactivated_at = NULL, deactivated_by = NULL, updated_at = now()
   WHERE id = v_user;
  DELETE FROM auth.sessions WHERE user_id = v_user;
  INSERT INTO public.audit_log (org_id, actor_id, actor_email, action, resource_type, resource_id, details)
  VALUES (NULL, NULL, 'Supabase SQL editor', 'gridmaster_account.promoted', 'user', v_user::TEXT,
          jsonb_build_object('targetUserId', v_user, 'targetEmail', v_email, 'reason', v_reason));
END;
$$;
```

Afterwards the restored Owner checks **Team** and **Security > Activity**, and
names a successor.

## What keeps this possible

- Two Owner accounts, with different email providers and their own two-factor.
- A successor who has agreed to it.
- Sealed access to Supabase, Vercel, Stripe, GitHub, the domain and the app
  stores that does not depend on one person's phone or email.

`apps/web/src/__tests__/owner-recovery-runbook.integration.test.ts` runs both
blocks above against the local database, so they can't fall behind the schema.
