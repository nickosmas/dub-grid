# 73h. Setup progress

Shipped 2026-12-28. No migration.

- `setupProgress` names the first step an organization hasn't done, up to its first
  published schedule, and when anything last moved forward. It is part of the
  organization health Gridmaster already reads, as `setup.progress`.
- "Last progress" is the latest of: the organization being made, a Super Admin
  joining or first signing in, a schedule area, job or staff member being added,
  and departments, certifications or roles being saved. Those last three have no
  dates of their own, so the activity log supplies them.
- The Super Admin's own staff record doesn't count as staff added.
- Organizations > Setup not finished shows the step and last progress as columns.
  An organization's Overview and Home say the same in a sentence.
- "Setup not finished" now includes an organization with everything set up that
  hasn't published yet. The setup risk in its health score is unchanged.
