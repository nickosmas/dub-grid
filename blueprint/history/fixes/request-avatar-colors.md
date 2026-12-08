# Fix: Request avatars use each person's stored color on the phone

**Type:** Fix
**Status:** complete (2026-12-08)
**Fixes:** F-252

## The problem

Every avatar uses the person's stored, balanced color except the phone's
request cards, which hashed the requester's id because the shift-request
payload carried no color. The same person could show one color on People and
another on their request.

## The fix

- The mobile shift-request reads in `packages/data-access/src/mobile.ts`
  embed `avatar_color` for the requester and the target.
- `mobileShiftRequestSchema` gains optional `requesterAvatarColor` and
  `targetAvatarColor`; `mapMobileShiftRequestRows` fills them.
- `RequestWho` takes `avatarColor` and passes it to `getAvatarTone`; Home, My
  schedule and Requests pass the requester's.

## Verify

- `apps/web/src/features/mobile/server/data.test.ts` checks both colors are
  mapped.
- Type-check across the workspace.
