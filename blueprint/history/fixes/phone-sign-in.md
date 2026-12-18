# Phone sign-in, refined

**Type:** Fix
**Status:** complete
**Design:** "Sign-in and first run, refined" canvas, boards `SignInOrg`,
`SignInCreds` and `SignInCode`, audit rows 13, 14, 17 and 18 (owner approved,
2026-12-12). Piece 2 of four; rows 15 and 16 (domain linking, app links) are a
separate piece and leave app config alone here.

## The problem

Walking the phone sign-in on the iPhone simulator:

1. **Row 13.** The organization field isn't focused, so the keyboard waits for
   a tap.
2. **Row 14.** The credentials step always reads "Welcome back!", which greets
   someone signing in for the first time right after the tour. The web reads
   "Sign in to Calm Haven".
3. **Row 17.** The two-factor code is one `000000` field and needs a tap on
   Verify and sign in.
4. **Row 18.** The phone has no terms line; the web's sign-in has one. The
   organization step carries a bare Privacy policy link instead.

All of it lives in `apps/mobile/src/features/auth/screens/LoginScreen.tsx`.

## The fix

- **Focus.** The organization field takes `autoFocus`. The stage mounts only
  once the remembered-organization read finishes, which already waits for the
  privacy (consent) decision, so the keyboard never rises under the consent
  sheet.
- **Heading.** The credentials step reads "Sign in to {organization}" with
  "Signing in at {slug}.dubgrid.com." under it (board `SignInCreds`).
  "Welcome back!" only when the step opened from the remembered organization,
  and the organization is remembered only once a sign-in succeeds: the lookup
  on the organization step no longer saves it, so a phone that has never
  signed in never says Welcome back. A returning phone keeps "Continue to
  {organization}." under it.
- **Code.** A `CodeBoxes` component in `features/auth/components`: six boxes on
  the auth field's style over one transparent input that owns the keyboard,
  focus, paste and autofill (`autoComplete="one-time-code"`, which is iOS
  `oneTimeCode` and Android `sms-otp`). Typed, pasted or autofilled digits fill
  the boxes (anything else is dropped); the sixth digit verifies at once. A
  failed code clears the boxes and refocuses, with the error under them. The
  Verify and sign in button goes; "Verifying your code" shows while it checks.
  Back to sign in stays.
- **Terms.** "By continuing, you agree to DubGrid's Terms of Service and
  Privacy Policy." under the buttons, each name a link opening the same
  `/terms` and `/privacy` pages the web links, in the in-app browser. On the
  organization step it replaces the Privacy policy link; it also sits under
  the credentials step's links, since that is where a remembered phone (or a
  link that fills the organization in) actually signs in, as the web shows it
  on both its pages.
- **Autofill hints.** Organization field: no autofill (`off`), so iOS stops
  offering passwords there. Email `username` (iOS `username`, Android's
  username hint, the account a saved password is filed under), password
  `current-password`, code `one-time-code`. Only `autoComplete`, never
  `textContentType`, as the typography contract test holds.

Must not break: remembered-organization flow and its late lookup, sign-in
handoff, MFA retry semantics on the server, Face ID password capture, the
keyboard Done bar, the dev first-run reset, fit tiers (`FitText`, compact
labels), contrast tokens.

## Build steps

- [x] **1. Organization and credentials steps.** Autofocus, heading and
      subtitle by remembered origin, no save on lookup, terms line on both
      steps, autofill hints. Done when the LoginScreen tests cover the new
      heading rules, focus and terms links and pass.
- [x] **2. Six-box code.** `CodeBoxes` plus its use in the MFA stage, verify on
      the sixth digit, clear on failure. Done when tests show typed, pasted and
      autofilled codes verify once on the sixth digit, junk is ignored, and a
      wrong code clears the boxes.
- [x] **3. Simulator proof.** Screenshots of the three stages on the iPhone
      simulator beside the boards, and a code typed and pasted verifying on the
      sixth digit. Done when the screenshots match the boards.

## Verify

- `npm run test:mobile`, `npm run type-check`, `npm run lint`.
- iPhone simulator: fresh first run lands on the organization step with the
  keyboard up after the privacy choice; Continue shows "Sign in to {org}";
  relaunch after a sign-in shows "Welcome back!"; a TOTP account reaches six
  boxes that verify on the sixth digit typed or pasted.
- Not verifiable on a simulator: SMS one-time-code autofill from Messages
  (needs a real SMS on a device) and Android `sms-otp` autofill.

## Outcome

- An organization an invite link remembered is saved with `signedIn: false`,
  so the first sign-in after an invite reads "Sign in to {organization}", not
  "Welcome back!". A successful sign-in saves it as signed in; a record from
  an older build reads as signed in.
- iPhone Air simulator, 2026-12-13: the organization step opened focused with
  the keyboard up, no password suggestions and the terms line; Continue read
  "Sign in to Calm Haven" and "Signing in at calmhaven.dubgrid.com."; a
  two-factor account reached six boxes, and a typed code verified on its
  sixth digit with no tap and signed in.
- Not proven on the simulator: the local stack was overloaded (load averages
  near 450), so GoTrue answered a wrong code with a 500 and timeouts, which
  correctly keep the code with Try again; the wrong-code clear, paste and the
  relaunch "Welcome back!" are covered by `LoginScreen.test.tsx`,
  `CodeBoxes.test.ts` and `session.test.ts`. SMS one-time-code autofill from
  Messages and Android `sms-otp` need a real device.
- iOS shows its Save Password prompt over the code step after the password
  is accepted, since the email and password hints are now right; typing
  resumes once it is dismissed.
- Owner, 2026-12-13, replacing the board's "Signing in at {slug}.dubgrid.com."
  line: the app stands on its own, so phone sign-in never shows where you are
  signing in on the web. The domain field has no `.dubgrid.com` suffix, the
  credentials step reads "Enter your email and password." under "Sign in to
  {organization}", and the web address appears only in "Need help with your
  domain?", as the way to find it. The phone still calls it the domain.
  Boards: "Phone sign-in without a web address" row on the canvas.
