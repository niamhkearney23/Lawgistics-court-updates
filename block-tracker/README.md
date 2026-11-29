# Block Tracker

Weekly block tracker and break-even dashboard for a five-lawyer firm.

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

## Pages

| Route | Who | Purpose |
|---|---|---|
| `/login` | all | Sign in |
| `/week/[monday]` | lawyer | Dashboard: check-in prompt, block strip, break-even, week picker |
| `/week/[monday]/plan` | lawyer | Weekly plan |
| `/check-in` | lawyer | Blocks waiting for confirmation |
| `/account` | all | Change password |
| `/admin/week/[monday]` | admin | All lawyers side by side |
| `/admin/lawyers/[id]/[monday]` | admin | View and correct one lawyer's blocks |
| `/admin/settings` | admin | Block value, weekly cost, share percent |
| `/admin/users` | admin | Create accounts, reset passwords, deactivate |

`/week`, `/plan` and `/admin` redirect to the current week.

## Checks

- `npm test` runs the unit tests for the money, date and block-state logic.
- `npm run typecheck` runs TypeScript.

## Design tokens

Colour, spacing, radii and type tokens are defined at the top of `src/app/globals.css`.
Type: Newsreader (headings), IBM Plex Sans (text), IBM Plex Mono (matter numbers and figures),
self-hosted through Fontsource.
