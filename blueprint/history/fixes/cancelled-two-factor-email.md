# Cancelling two-factor setup no longer says a method was removed

**Type:** Fix

Leaving two-factor setup before entering the code sent "A sign-in verification
method was removed", though two-factor was never on (owner, 2026-12-27).
Supabase sends that email whenever a person unenrolls a factor, finished or
not. The unfinished one is now dropped through Auth Admin, which sends nothing,
after its status is read again. Turning two-factor off is unchanged and still
sends the email. The activity log says the setup was cancelled.
