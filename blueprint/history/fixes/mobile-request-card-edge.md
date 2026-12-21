# Request cards keep their edge on the phone's white page

**Type:** Fix
**Status:** verified

## The problem

When the light page and sheets turned white (#1350), cards began to rely on
the shared shadow for their edge. The phone's request card and the summary box
in confirmation sheets had been drawn flat for the old gray page, so they
vanished: Past requests read as loose text with no cards.

## The fix

- Both carry the shared card shadow; dark mode keeps its hairline.
- `card-edge.test.ts` reads every style in the app and fails when a white card
  has no shadow.

## Verify

On the phone in light mode, open Requests, then Past requests: each request is
its own card. Approve or cancel a request: the summary in the sheet is a card.
