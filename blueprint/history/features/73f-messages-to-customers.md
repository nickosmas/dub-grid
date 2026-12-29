# 73f. Messages to customers

Shipped 2026-12-28. Migration 200.

- `platform_messages` holds what was sent and until when, and
  `platform_message_organizations` the organizations it went to when that was not
  all of them. `send_platform_message` saves both together. If every chosen
  organization is deleted, the message reaches nobody.
- Messages is a page under Customers for Owners and Administrators
  (`messages.send`). Sending asks for fresh proof and counts toward the hourly
  limit on high-impact changes. Stopping one is quick, since it undoes a mistake.
- The form shows the message as people will see it. "Show it through" ends at the
  end of that day where the sender is.
- `PlatformMessages` draws each one as a quiet strip under the header, beside the
  outage strip. `/api/platform-messages` picks them from the caller's own session,
  never from anything the browser sends, and is asked again every five minutes.
- Web only. The phone's Home has its own rules on what may appear there, so that
  needs a design first.
