# Block Tracker

Weekly block tracking and break-even reporting for a five-lawyer firm. Part of Lawgistics OS.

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
2. **Schema.** Run `supabase/migrations/0001_init.sql` in the SQL editor.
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
| `/admin/week/[monday]` | admin | Firm overview: KPIs, block heatmap, performance table, needs-attention panel |
| `/admin/lawyers/[id]/[monday]` | admin | One lawyer: calendar, finances, block corrections, audit activity |
| `/admin/settings` | admin | Block value, weekly cost, share percent |
| `/admin/users` | admin | Create accounts, reset passwords, deactivate |

`/week`, `/plan`, `/admin` and `/admin/lawyers/[id]` redirect to the current week.
Lawyers get a fixed bottom navigation on phones and a top bar from tablet width.
Admins get a collapsible sidebar from tablet width (the choice is remembered) and bottom navigation on phones.
Every admin route is gated in `src/app/(app)/admin/layout.tsx`, so a non-admin receives a server redirect before anything renders.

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

## Lawgistics OS design system

`src/styles/tokens.css` is the foundation for every Lawgistics OS product. All tokens use the `--lg-` prefix
and components read only tokens: no raw colour, size or radius values elsewhere.

| Group | What it defines |
|---|---|
| Neutrals | Warm grey background `#F7F7F5`, white surfaces, ink `#16161D`, two border weights |
| Brand | Deep indigo `#3A34A3` with hover, soft, tint and border steps |
| Inverse | Indigo-black surface for the sidebar, toasts and tooltips |
| Semantic | Success, warning and danger, each as text, soft background, fill and mid tone. Text on soft and on fill passes 4.5:1 |
| Spacing | 8px grid with a 4px half step |
| Radii | 4, 6, 8, 12 |
| Elevation | Borders carry structure. One shadow, used only for things that float (toasts, tooltips) |
| Type | Geist for the interface, Geist Mono for matter numbers and overlines, tabular numerals for money |
| Motion | Three durations and one easing curve; all motion is disabled under `prefers-reduced-motion` |

Type hierarchy: tight semibold display figures, quiet 14px titles, and uppercase Geist Mono overlines for metadata
(dates, column headers, metric labels).

Reusable pieces:
- `src/components/ui`: `Wordmark` (stacked, inline and inverse), `Money`, `Progress`, `WeekSegments`, `BreakEvenTrack`,
  `Avatar`, `StatusLabel`, `EmptyState`, toasts, skeletons.
- `src/components/shell`: top bar, phone tab bar and the admin sidebar. A new product passes its own name to `Wordmark`
  and its own items to the shells.
- Status is never carried by colour alone: every state has an icon or label as well.
- The phone tab bar is opaque with a hairline rule and respects the home-indicator safe area. Page content,
  sticky save bars and toasts all clear it.

## Checks

- `npm test` runs the unit tests for the money, date and block-state logic.
- `npm run typecheck` runs TypeScript.
