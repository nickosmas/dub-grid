# Documentation project instructions

Customer-facing DubGrid documentation, published by Mintlify from this folder.
Engineering reference, runbooks, and operational material live in `internal/`
and are never published.

## About this project

- Pages are MDX files with YAML frontmatter
- Configuration lives in `docs.json`
- Run `npx -p mint@4.2.942 -p openapi-types@12.1.3 mint dev` from this folder
  to preview locally. Keep the version in step with the root `docs:*` scripts;
  `openapi-types` works around a dependency Mint's bundle omits.
- Mintlify deploys from `main`, so a page ships when a release PR merges

## The Help page in the app

People read these pages at `/help`, signed in to their organization. Who sees
a page, or a section of one, is set in
`apps/web/src/features/help/server/access.ts`, which follows the permission
that opens that part of the app. A new page must be added there and to
`docs.json`, and a renamed heading that has a rule must be renamed there too.
The app reads headings, paragraphs, lists, tables, `<Note>`, `<Steps>` and
`<kbd>`; its test fails on anything else.

## Verification commands

Run documentation checks from the repository root:

- `npm run docs:inventory` regenerates the committed source inventory. Run it
  only when intentionally accepting a source change.
- `npm run docs:check` performs the fast, read-only documentation contract
  check.
- `npm run docs:check:closed` performs the same check and rejects a planned,
  pending, or otherwise unverified manifest entry.
- `npm run docs:validate` runs Mintlify configuration and MDX validation.
- `npm run docs:links` runs Mintlify's broken-link check.
- `npm run docs:verify` runs the strict contract, Mintlify validation, and
  broken-link checks in release order. It never regenerates the inventory.

Do not edit generated files under `internal/documentation/generated/` by hand.
Do not present a pending or planned manifest entry as verified current truth.

## Audience

Write for the people who use DubGrid: staff checking a schedule, managers
building one, and super admins configuring an organization. Assume no
knowledge of the codebase.

## Terminology

- Write **Organization**, never "workspace" and never the abbreviation "org".
  `org` is a code identifier only.
- Several labels are customizable per organization. Name the default, and say
  it is configurable rather than presenting it as fixed: Schedule Areas
  (formerly Focus Areas), Departments (formerly Scheduled Departments), Certifications
  (formerly Skill Levels), shift codes, absence types, and role labels.
- Groups of people who aren't scheduled are **Administrative Teams**, always
  spelled out (formerly management departments). One is "a team" or "an
  administrative team".
- Write training guidance from the reader's perspective: say **your
  organization**. Mention several organizations only where someone is
  switching between or otherwise using more than one.
- Customer-facing roles are Super Admin, Admin, and User. Admin access is a
  per-person set of permissions granted individually, not a role template.

## Content boundaries

- Do not name or document internal support roles or tools, including
  impersonation, audit-log internals, or organization lifecycle operations.
  Say **DubGrid support** when public guidance needs a support reference.
- Practice Mode (`sandbox` in code) is documented only as where lessons run (Learn DubGrid). Say
  that nothing done there affects the real schedule, never how it works.
- Do not document feature flags or internal APIs.
- Reports, billing, the permissions editor, and organization settings are
  deliberately web-only. Say so where it matters instead of describing a
  mobile equivalent that does not exist.
- Never reference environment variables, migrations, project refs, or anything
  from `internal/`.

## Style preferences

- Use active voice and second person ("you")
- Keep sentences concise, one idea per sentence
- Use sentence case for headings
- Write to be scanned. Give each view or task its own `###` heading, then one or
  two opening sentences, then short bullets, numbered steps for a task, or a
  table for "what this mark or control means". `features/schedule-grid.mdx` is
  the model
- Keep a paragraph to 60 words, and a bullet or table cell to 35. The Help
  page's test (`content.test.ts`) fails on a longer one. When a feature grows,
  add a bullet or a heading, never another sentence to a full paragraph
- Leave out what the screen already shows, such as what an arrow does or how wide
  a window is. Keep rules, limits, warnings and who can do what
- Bold for UI elements: Click **Settings**
- Code formatting for file names, commands, paths, and code references
- No em dashes. Use a comma, parentheses, a colon, or rephrase.

## Accuracy

This folder was seeded by Mintlify's one-time scan of the codebase, which
produced some confident but wrong statements. Verify behavior against the app
or the source before documenting it, and treat an existing page as a draft
rather than a reference.
