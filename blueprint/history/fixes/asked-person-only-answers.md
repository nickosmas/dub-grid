# Fix: Whoever is asked only answers

**Type:** Fix
**Status:** complete

## Problem

- A manager asked to swap got three ways to end one request: Accept and Decline
  on its row, then Cancel request with a note field under its shifts (owner,
  2026-12-29). The manager's power to withdraw a request a teammate hasn't
  answered counted the manager as that teammate.
- The note field named the manager writing it ("Note to Vincent and Nico"), and
  belonged to Cancel request alone, so a note typed before Accept or Decline
  was never sent.
- Found on the way: the phone app offered an approver Approve and Decline on
  their own request, which the web never does.

## Fix

- `canCancelShiftRequest` in `@dubgrid/domain` decides who may withdraw a
  request, for both apps. A manager who was asked accepts or declines, and has
  no Cancel request and no note.
- `describeShiftRequestNoteRecipients` leaves out whoever writes the note, on
  the web's requests, shift panel and Home, and on the phone.
- On the phone, nobody decides their own request.
