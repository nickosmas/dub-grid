# Fix: The mobile apps have a release build pipeline

**Type:** Fix
**Status:** not started

> **On hold by the owner's decision (2026-10-19)** until the legal path for
> publishing is settled. Don't restore or build this spec, and don't create
> store, Expo or Firebase accounts, until the owner says to resume. The work
> so far is on `fix/mobile-release-pipeline` (`ccc595dd` setup guide,
> `3125cc18` Expo slug `dubgrid`), unmerged.

> Parked on 2026-10-19 because `current-feature.md` holds the double-shift
> picker fix. Move this file into `blueprint/context/current-feature.md` once
> that fix is completed, then run `/implement`.

### The problem

Split from `blueprint/history/fixes/mobile-store-readiness.md` (step 7) on
2026-10-19, because it needs accounts only the owner holds. That fix made the
app itself ready for review. What is still missing is the pipeline that
produces a signed store build:

- **No release pipeline.** There is no `eas.json`, and `app.json` has no
  `extra.eas.projectId` or `owner`.
- **No push in a standalone build.** Without the project ID, push
  registration throws `MissingPushProjectIdError`
  (`apps/mobile/src/features/notifications/lib/push-permission.ts`).
- **Android can't get an FCM token.** There is no `android.googleServicesFile`.
- **Debug-key signing.** A local Gradle release build signs with the debug
  keystore.

### The fix

Configure EAS Build from `app.json` and a new `apps/mobile/eas.json`, with
EAS-managed signing credentials and the production values in an EAS
environment, so a store build never depends on a local `.env.local`.

It must not break:

- Local development: `npm run dev`, `lan`, `phone` and `ios`/`android` keep
  reading `.env.local`.
- The release URL rules from `mobile-store-readiness` step 1: a production
  build must pass them with the EAS environment's values.
- `app.json` is a high-risk file (`apps/mobile/AGENTS.md`); show each change
  with the introspected result.

### Owner prerequisites (accounts only the owner holds)

1. Run `npx eas-cli init` from `apps/mobile` (or create the project on
   expo.dev) and share the project ID and owner.
2. Create a Firebase project with Android app `com.dubgrid.mobile`, download
   `google-services.json`, and upload the FCM V1 service account key to EAS
   credentials. The file is not a secret (Firebase intends it to be
   committed); say if you'd rather keep it out of git, and step 1 will read
   it from an EAS file variable instead.
3. In the Apple Developer account, register `com.dubgrid.mobile` with the
   Push Notifications capability, and upload an APNs key to EAS.
4. Put the three production values in an EAS environment named `production`:
   - `EXPO_PUBLIC_SUPABASE_URL`;
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`;
   - `EXPO_PUBLIC_API_BASE_URL=https://www.dubgrid.com` (www, never the
     apex).
5. Create the App Store Connect and Play Console app records.
6. Create a reviewer organization in production (never Arden Wood), with
   realistic data, billing paused so it never locks, and a reviewer account
   with no two-factor and a unique password.

The same list is the "Before the first build" checklist in
`internal/mobile-release-qualification.md`.

### Build steps

- [ ] **1. EAS configuration.** _Needs prerequisites 1, 2 and 4._ Add
      `extra.eas.projectId`, `owner` and `android.googleServicesFile` (or the
      EAS file variable) to `app.json`. The `slug` is already `dubgrid`, to match
      the Expo project (3125cc18 on this branch). Add `apps/mobile/eas.json` with
      `cli.appVersionSource: "remote"` and two profiles: `preview` (internal
      distribution) and `production` (store distribution,
      `autoIncrement: true`, Android app bundle), both on the `production` environment. A
      `development` profile waits until `expo-dev-client` is adopted; the
      Debug simulator build is plain React Native today.
      _Done when_ `npx expo config --type public` shows the project ID and
      owner, `npx eas-cli config --profile production` resolves for iOS and
      Android with the `production` environment's values, and those values
      pass `validateMobileEnv` in release mode.
- [ ] **2. First signed builds.** _Needs every prerequisite; the owner starts
      the builds._ Run a `production` build per platform with EAS-managed
      credentials, install it on a device, sign in to the reviewer
      organization, and confirm a push token registers without
      `MissingPushProjectIdError`.
      _Done when_ sections 1 and 2 of
      `internal/mobile-release-qualification.md` record the project ID, the
      build IDs, the credential fingerprints and one token registration per
      platform. Section 3 (push delivery end to end) can follow in 40e4.

### Verify

- `npm --workspace @dubgrid/mobile run type-check` and `npm run test:mobile`
  pass.
- `npx expo-doctor` passes.
- The `production` builds install on a real iPhone and Android phone, sign
  in, and receive a test push.

### Out of scope

- `eas submit` and store listing content. Each submission needs a separate
  yes.
- Over-the-air updates (`expo-updates`); not installed.
- Adopting `expo-dev-client`.
