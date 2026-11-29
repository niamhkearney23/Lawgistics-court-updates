# Block Tracker

Weekly block tracking and break-even reporting for a five-lawyer firm. By Thomas Philip.

- Next.js (App Router, TypeScript), Supabase (auth and Postgres with row level security), Netlify.
- Mobile first. Timezone Asia/Kuala_Lumpur. Currency RM.
- 10 blocks a week: Monday to Friday, AM and PM. The week resets each Monday; past weeks stay viewable.

## How it works

| Thing | Rule |
|---|---|
| Plan | Each lawyer assigns an iManage matter number to each block. Editable until the block is confirmed or its day has passed. |
| Check-in | AM opens at 12:00, PM at 17:00 (Kuala Lumpur). Pre-filled from the plan: one tap to confirm, or change the matter first. |
| States | Planned, confirmed, missed. A block is missed if it is not confirmed by the end of its day. |
| Late | A missed block can still be confirmed. It then counts as billed and is flagged late. |
| Billed | Confirmed blocks x block value (late confirmations included). |
| Break-even | Billed / weekly cost, capped at 100%. |
| Profit | Billed - weekly cost, shown once billed exceeds cost. |
| Full-week target | (10 x block value) - weekly cost. |
| Share | Shown only when `share_percent` is set for that lawyer. |
| Settings | Effective-dated. A change applies from the Monday chosen; earlier weeks keep their figures. |

Check-in times are set in two places that must agree: `CHECK_IN_OPENS` in `src/lib/dates.ts`
and `block_opens_at` in the migration.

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
2. **Schema.** Run `supabase/migrations/0001_init.sql`, then `supabase/migrations/0002_standings.sql`, in the SQL editor.
3. **Environment.** Copy `.env.example` to `.env.local` and fill in the project URL, anon key and
   service role key.
4. **Accounts.** Copy `scripts/seed-users.example.json` to `scripts/seed-users.json`, replace the
   email addresses, then run `npm run seed`. It creates the admin and the five lawyers with
   their block value and weekly cost, and prints a temporary password for each once.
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
| `/week/[monday]` | lawyer | Dashboard: greeting, weekly completion ring, current check-in, overdue check-ins (collapsed), five-day calendar, financial performance, week navigation |
| `/week/[monday]/plan` | lawyer | Weekly plan |
| `/check-in` | lawyer | Focused check-in: one tap to confirm the planned matter, or change it first |
| `/account` | all | Profile, change password, sign out |
| `/standings/[monday]` | all | Friendly firm leaderboard (see below) |
| `/admin/week/[monday]` | admin | Firm overview: KPIs, block heatmap, performance table, needs-attention panel |
| `/admin/lawyers/[id]/[monday]` | admin | One lawyer: calendar, finances, block corrections, audit activity |
| `/admin/settings` | admin | Block value, weekly cost, share percent |
| `/admin/users` | admin | Create accounts, reset passwords, deactivate |

`/week`, `/plan`, `/admin` and `/admin/lawyers/[id]` redirect to the current week.
Both roles get a slim ink sidebar from tablet width (collapsible, and the choice is remembered) and a bottom tab bar on phones.
Every admin route is gated in `src/app/(app)/admin/layout.tsx`, so a non-admin receives a server redirect before anything renders.

## Plan value (prioritising the week)

The Plan page shows what the plan is worth as the lawyer fills it in, so the best use of the 10 blocks comes first.
Everything is derived from the block value and weekly cost already in settings; there is no new data and no schema change.

| Figure | Meaning |
|---|---|
| Projected revenue | (blocks done + blocks planned) x block value, if every planned block is confirmed |
| Projected contribution / Short of break-even | Projected revenue less weekly cost; before break-even it shows the shortfall and how many more blocks are needed |
| Still open | Upcoming blocks with no matter yet, and what they are worth if filled (open x block value) |

Missed blocks are gone and count for nothing. If break-even can no longer be reached with the blocks left, the page says so.
It is a projection, never billing, and is labelled that way. On phones the matter fields come first and a one-line version
sits beside the Save button; the full summary follows the days. The calculation is `planProjection` in `src/lib/money.ts`.

## Pace: reaching the target early frees up the week

The aim of the week is to hit break-even early, so the rest of the week is free. If break-even takes 4 blocks and the
fourth is confirmed on Tuesday PM (block 4 of 10), the 6 blocks after it are free.

- **Blocks to target** is `ceil(weekly cost / block value)`: 4 for RM 1,500 blocks, 3 for Kimberley's RM 2,000 blocks.
- **Where it was reached** is the block, in week order from Monday AM, at which the running count of confirmed blocks
  hits that number. **Blocks free** is the number of blocks after it. Missed blocks never count.
- **Projected:** if the target has not been reached yet, the same calculation runs over confirmed plus planned blocks,
  and is shown as "Free on plan". On the Plan page it updates live as matter numbers are typed.
- Past weeks are worded in the past tense ("That left 6 blocks free").

"The target" here is break-even. The full-week profit target needs all 10 blocks by definition, so it can never free any.
The calculation is `targetPace` in `src/lib/pace.ts`.

## Standings (healthy competition)

A firm leaderboard, built to be friendly rather than a podium. It is a ruled list with no medals, no red and no
"last place" styling.

- **Confirmed on the day:** blocks confirmed without lateness this week, out of 10. A late confirmation still bills,
  but does not count here. Ties share a place (1, 2, 2, 4). A streak is a run of consecutive weeks with all 10
  confirmed on the day.
- **Break-even progress:** each lawyer's progress towards their own break-even. **Admin only.**

**What lawyers can see about each other:** a name, a count out of 10 and a streak, and nothing else. No money, no matter
numbers, and nothing that separates a late block from a missed one. This is enforced in the database, not the page:
lawyers still cannot read colleagues' rows. They call `standings(week)` (migration `0002`), a security-definer function
that returns exactly `lawyer_id, display_name, on_time, streak_weeks` for active lawyers, and refuses anonymous callers.
Admin sees both boards. To show the break-even board to lawyers too, it would need its own function.

## How money is labelled

All figures come from confirmed blocks, so the interface calls them estimates everywhere.
The app holds no invoicing or payment data and never presents these numbers as billed or collected.

| Label in the app | Calculation |
|---|---|
| Estimated revenue | Confirmed blocks x block value |
| Operating costs | Weekly cost; firm-wide it is the sum across lawyers |
| Break-even | Estimated revenue / weekly cost, capped at 100% |
| Blocks to break-even | ceil(weekly cost / block value) - confirmed blocks, floored at 0. Display only; derived from the same two settings |
| Estimated contribution (lawyer view) | Estimated revenue - weekly cost, shown once revenue exceeds cost; before that the row reads "To break-even" |
| Estimated contribution (admin table) | The same subtraction, shown signed so lawyers can be compared before break-even |
| Estimated contribution (firm) | Sum of estimated revenue - sum of weekly costs; negative until the firm passes break-even |
| Blocks confirmed (firm) | Confirmed blocks against blocks whose check-in has opened so far |

The break-even track draws estimated revenue on a scale from RM 0 to full-week revenue (10 x block value),
with a marker at weekly cost. Revenue past the marker is drawn in the success tone.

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

- `src/components/ui`: `Wordmark`, `PageHeading`, `Money`, `Progress`, `WeekSegments`, `BreakEvenTrack`, `Avatar`, `StatusLabel`, toasts, skeletons.
- `src/components/shell`: `AppShell`, sidebar and tab bar.
- `src/components`: `Planner`, `CheckInHero`, `FinanceOverview`, `FinanceStatement`.
- A new product passes its own name to `Wordmark` and its own items to `AppShell`.

## Checks

- `npm test` runs the unit tests for the money, date and block-state logic.
- `npm run typecheck` runs TypeScript.
