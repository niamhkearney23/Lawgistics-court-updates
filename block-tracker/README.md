# Block Tracker

Weekly block planning and fee tracking for a five-lawyer firm. By Thomas Philip.

- Next.js (App Router, TypeScript), Supabase (auth and Postgres with row level security), Netlify.
- Mobile first. Timezone Asia/Kuala_Lumpur. Currency RM.
- 10 blocks a week: Monday to Friday, AM and PM. The week resets each Monday; past weeks stay viewable.

## How it works

The measure is fees earned against a weekly target, per lawyer. Fees come from fee agreements, one per matter,
split into milestones. No single matter takes the whole week.

| Thing | Rule |
|---|---|
| Matter | A file with an iManage matter number, a lawyer, and (optionally) its fee agreement PDF. |
| Milestone | A stage of a matter: description, due date (from Core Matter), fee amount (from the fee agreement), completed date. A fee of 0 is a plain deadline. |
| Fees earned | The fee of a milestone counts in the Monday to Sunday week (Kuala Lumpur) in which it is marked complete. Earned is not invoiced and not collected. |
| Weekly target | Set per lawyer by admin in Settings, effective-dated. The example seed uses RM 10,000 for Sadya, Frantasia and Chyi and RM 16,000 for Ferhat and Kimberley. Weekly cost (RM 5,000) is kept for reference. |
| Pace | Day-level: if the target is reached on Tuesday, Wednesday to Friday (6 blocks) are free. Before it is reached, the same sum runs on every open milestone due this week. |
| Plan | Each lawyer gives each block a matter number. The plan page shows which milestones due have a block. Editable until the block is confirmed or its day has passed. |
| Check-in | AM opens at 12:00, PM at 17:00. Pre-filled from the plan: one tap to confirm, or change the matter first. |
| States | Planned, confirmed, missed. Missed if not confirmed by the end of its day; can still be confirmed, then flagged late. |
| Kinds of work | A deadline with a fee (do it, it earns), a deadline with no fee (the lawyer decides), and a fee with no deadline (could be pulled forward to close a gap to the target). |
| No-fee deadline | Do it, Defer to a later date (the original date is kept) or Delegate to a named person. A delegated item leaves the lawyer's lists. Until decided it gets no block on the plan page, and admin sees how many are undecided. |
| Share | Optional per lawyer: a percentage of fees beyond the weekly cost (15% for Sadya, Frantasia, Chyi and Ferhat, 30% for Kimberley on the deferred scheme in the example seed). RM 11,000 beyond cost at 15% is RM 1,650. Shown only when set. |
| Undo | A lawyer can reopen a milestone completed the same day. After that only admin can. |

Check-in times are set in two places that must agree: `CHECK_IN_OPENS` in `src/lib/dates.ts`
and `block_opens_at` in the migration. Revenue is no longer derived from blocks; `block_value` stays in settings for reference only.

## Getting due dates and fees in

1. **Fee agreement.** Admin opens a matter, uploads the PDF (max 5 MB, PDF only) and types each stage with its fee.
   iManage is not connected, so the agreement is stored privately in Supabase Storage (`fee-agreements`) and the matter can carry an iManage reference.
2. **Due dates.** Admin adds milestones by form, or imports from Core Matter at `/admin/import`: paste rows or choose a CSV, then Preview, then Import.
   Export from Core Matter as CSV (save Excel as CSV first).
   - Required columns: matter, due, description. Optional: title, client, lawyer, fee.
   - Common header names are matched (for example "Matter No", "Due Date", "Stage", "Fee", "Fee Earner").
   - Dates are day/month/year or yyyy-mm-dd. Fees accept `RM 1,500`.
   - Importing again does not duplicate: matter number, due date and description identify a row. Rows with an unknown lawyer are reported, not guessed.

## Access

- Lawyers see only their own profile, settings, blocks and audit events. This is enforced in
  Postgres by row level security, not only in the UI.
- Lawyers cannot write to tables directly. Plans and check-ins go through the `set_plan` and
  `confirm_block` database functions, which stamp server time and decide the late flag.
- Admin sees everyone, edits settings, corrects any block (`admin_update_block`) and manages accounts.
- Every block change is recorded in `block_events`.
- No public sign-up. Admin creates accounts.

## Setup

1. **Supabase project.** Create one, then in Authentication > Sign In / Providers turn off
   "Allow new users to sign up" and keep the Email provider on.
2. **Schema.** Run `supabase/migrations/0001_init.sql`, `0002_standings.sql`, then `0003_matters.sql`, then `0004_triage.sql` in the SQL editor, in that order. `0003` also creates the private `fee-agreements` bucket.
3. **Environment.** Copy `.env.example` to `.env.local` and fill in the project URL, anon key and
   service role key.
4. **Accounts.** Copy `scripts/seed-users.example.json` to `scripts/seed-users.json`, replace the
   email addresses, then run `npm run seed`. It creates the admin and the five lawyers with
   their weekly target (and block value and weekly cost), and prints a temporary password for each once.
   `seed-users.json` is git-ignored.
5. **Run.** `npm install`, then `npm run dev`.

## Deploy on Netlify

- If this app sits in a subfolder of the repository, set **Base directory** to that folder.
- Build command `npm run build`, publish directory `.next` (already in `netlify.toml`).
- Add the three environment variables from `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` must
  not be exposed to the browser; it is only read on the server.

## Screens

| Route | Who | Purpose |
|---|---|---|
| `/login` | all | Sign in |
| `/week/[monday]` | lawyer | Dashboard: fees earned against target, pace, check-in, due milestones with Mark complete, blocks, statement |
| `/week/[monday]/plan` | lawyer | Weekly plan |
| `/check-in` | lawyer | Focused check-in: one tap to confirm the planned matter, or change it first |
| `/account` | all | Profile, change password, sign out |
| `/standings/[monday]` | all | Friendly firm leaderboard (see below) |
| `/admin/week/[monday]` | admin | Firm overview: KPIs, block heatmap, performance table, needs-attention panel |
| `/admin/lawyers/[id]/[monday]` | admin | One lawyer: calendar, finances, block corrections, audit activity |
| `/matters` | lawyer | Own matters, due milestones, fee agreement download |
| `/admin/matters` | admin | Register of matters; add, edit, upload agreements, milestones |
| `/admin/import` | admin | Import due dates from Core Matter (CSV or paste) |
| `/admin/settings` | admin | Weekly target, weekly cost, block value, share percent |
| `/admin/users` | admin | Create accounts, reset passwords, deactivate |

`/week`, `/plan`, `/admin` and `/admin/lawyers/[id]` redirect to the current week.
Both roles get a slim ink sidebar from tablet width (collapsible, and the choice is remembered) and a bottom tab bar on phones.
Every admin route is gated in `src/app/(app)/admin/layout.tsx`, so a non-admin receives a server redirect before anything renders.

## Standings (healthy competition)

A firm leaderboard, built to be friendly rather than a podium. It is a ruled list with no medals, no red and no
"last place" styling.

- **Confirmed on the day:** blocks confirmed without lateness this week, out of 10. A late confirmation still bills,
  but does not count here. Ties share a place (1, 2, 2, 4). A streak is a run of consecutive weeks with all 10
  confirmed on the day.
- **Fees earned:** each lawyer's fees against their own target. **Admin only.**

**What lawyers can see about each other:** a name, a count out of 10 and a streak, and nothing else. No money, no matter
numbers, and nothing that separates a late block from a missed one. This is enforced in the database, not the page:
lawyers still cannot read colleagues' rows. They call `standings(week)` (migration `0002`), a security-definer function
that returns exactly `lawyer_id, display_name, on_time, streak_weeks` for active lawyers, and refuses anonymous callers.
Admin sees both boards. To show the fees board to lawyers too, it would need its own function.

## How money is labelled

Fees are earned when a milestone is completed. The app holds no invoicing or payment data and never presents them as invoiced or collected.

| Label in the app | Calculation |
|---|---|
| Fees earned | Sum of fees of milestones completed in the week |
| Target | The lawyer's weekly target on that week |
| To go | Target less earned, floored at 0 |
| Due this week | Open milestones due in the week (and overdue ones), not yet earned |
| Overdue | Open milestones with a due date before today |
| Firm | Sum across lawyers; "n of 5 reached" counts lawyers at or over their own target |

Matter access is enforced in Postgres: lawyers read only their own matters and milestones and complete them only through
`complete_milestone`. Agreement PDFs are read through a server route that checks the matter first.
Every milestone change is recorded in `milestone_events` (admin only).

## Thomas Philip design system

`src/styles/tokens.css` is the foundation for every Thomas Philip product. All tokens use the `--lg-` prefix
and components read only tokens.

### Principles

1. **Content sits on the page.** Structure comes from thin rules and space. There are no floating cards.
2. **Ink navy is the brand surface.** It is used for the sidebar, the check-in panel and the primary button, and nowhere else.
3. **Cobalt means "current" or "due".** It marks today, an open check-in, links and focus. It is never a general button colour.
4. **Numbers lead.** Money is large, tabular and undecorated. The currency code is set small beside headline figures and at full size in statements.
5. **Nothing smaller than 12px. Corners are 2px or 4px.** One shadow exists, for toasts.

### Tokens

| Group | Values |
|---|---|
| Page and surfaces | Warm off-white `#F8F7F4`, white for inputs and planned blocks, a wash for hover, two rule weights |
| Text | Primary `#15171A`, secondary `#4D5159`, muted `#737780` (labels at 13px and above only: it is 4.2:1 on the page) |
| Brand | Ink navy `#111827` with raised and rule steps, cobalt `#3454D1` |
| States | Sage (confirmed), ochre (late), terracotta (missed), each as text, wash, fill and mid tone |
| Spacing | 4, 8, 12, 16, 24, 32, 48, 64. Page gutter 20px on phones, 40px from tablet, 56px on wide screens |
| Type | Geist, Geist Mono for matter numbers. Sizes 12, 13, 14, 15, 17, 20, 28, 36, 48, 60 |
| Controls | 48px on touch, 40px from tablet width |
| Motion | Three durations and one curve; disabled under `prefers-reduced-motion` |

### Typography

- **Page title:** 28px on phones, 36px on tablets, 48px on desktop, weight 500, tight tracking.
- **Display figures:** 28 to 60px by breakpoint, weight 500, tabular numerals.
- **Section title:** 15px semibold. Used sparingly; a section without a useful title has none.
- **Eyebrow:** 12px uppercase, tracked, muted. One line of context above a title or figure.
- **Body:** 15px. Secondary copy 13 to 14px in the secondary text colour.

### Navigation

- From tablet width: a slim ink sidebar (208px, or a 60px rail). Text and a small functional icon per item;
  the current item is marked with a cobalt bar. It collapses, and remembers the choice.
- On phones: a top bar with the wordmark and a bottom tab bar. The current tab is marked with a short cobalt rule.
  Content, sticky save bars and toasts all clear the tab bar and the home indicator.
- One shell (`AppShell`) serves every role; the role decides the items.

### Interactive states

- **Hover:** a wash on rows; a darker outline on blocks and controls. No lift, no glow.
- **Focus:** a 2px cobalt outline with a 2px offset, white on ink surfaces.
- **Pressed:** reduced opacity.
- **Status** is never colour alone: each state has a label or glyph.

### Responsive behaviour

| Width | Layout |
|---|---|
| Under 768px | Single column designed for the phone: check-in first, then the ten blocks as a row per day, then finance. Tab bar. |
| 768 to 1023px | Sidebar rail. Planner switches to a column per day. Single content column. |
| 1024px and up | Two columns: finance and planner on the left; check-in panel, statement or needs-attention on the right. |
| 1280px and up | Wider gutters and larger display figures. |

### Components

- `src/components/ui`: `Wordmark`, `PageHeading`, `Money`, `Progress`, `WeekSegments`, `TargetTrack`, `Avatar`, `StatusLabel`, toasts, skeletons.
- `src/components/shell`: `AppShell`, sidebar and tab bar.
- `src/components`: `Planner`, `CheckInHero`, `FeeOverview`, `FeeStatement`, `PlanCoverage`.
- A new product passes its own name to `Wordmark` and its own items to `AppShell`.

## Checks

- `npm test` runs the unit tests for the money, date and block-state logic.
- `npm run typecheck` runs TypeScript.
