# Lawgistics practice-operations site

The B2B site for Lawgistics in Malaysia, the enquiry form behind its one call to action, and the internal pipeline that takes an enquiry from first contact to a paid pilot.

It sells one thing: the **Practice Operations Pilot**, a six-week, fixed-fee service that gives an independent lawyer or a small firm one dependable way of turning enquiries into open matters.

> This repository is public. Internal commercial documents (pricing, sales materials, the acquisition plan) are deliberately not in it, and `/internal/` is git-ignored so they cannot be added by accident.

## What is here

| Part | Where | Notes |
| --- | --- | --- |
| Public pages | `src/app/(site)` | Home, the pilot, Lawgistics OS, About, Discuss your practice, Privacy notice |
| Every fact and every line of the offer | `src/content` | The only place facts live. Unknown facts are `null` or empty and are never shown to the public |
| Enquiry form | `src/app/(site)/discuss`, `src/lib/intake.ts` | The visitor is told "received" only after the row is saved |
| Internal pipeline | `src/app/admin` | Sign-in, stages, notes, next actions, proposed values, confirmed revenue, drafts, CSV export, launch checklist |
| Database | `netlify/database/migrations`, `src/lib/enquiries.ts` | Postgres. Netlify Database in production, an embedded Postgres locally |
| Tests | `tests`, `tests/e2e` | Unit and database tests, and browser tests against a production build |

## Run it on your own machine

Node 22 or later.

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3000. The first run creates `.env.local` with a sign-in for your machine and prints it in the terminal; the pipeline is at http://127.0.0.1:3000/admin. Enquiries you submit locally are kept in `.data/`, which is git-ignored.

In development, amber dashed boxes mark facts that have not been supplied yet (for example the people who deliver the pilot). They are never rendered in a production build. `npm run preview` builds and serves the site exactly as visitors will get it.

## Check it

```bash
npm run typecheck     # TypeScript
npm run lint          # ESLint
npm run test          # unit and database tests
npm run test:e2e      # builds, then drives a real browser through the whole journey
npm run launch:check  # what still has to be supplied or decided before launch
```

## Deploy

Create a **new** Netlify project from this repository (do not reuse `lawgistics-court-updates`: it serves a different site). Netlify detects Next.js, provisions the database because `@netlify/database` is a dependency, and applies the migrations on each deploy.

Set these under Project configuration > Environment variables, scoped to Builds and Functions, then redeploy:

| Variable | What it is |
| --- | --- |
| `ADMIN_USERS` | Who may sign in to `/admin`. Create the value with `npm run admin:user` |
| `SESSION_SECRET` | Signs sessions. `npm run admin:user` prints one |
| `SITE_URL` | The public address, for example `https://practice.example.my` |
| `ENQUIRY_WEBHOOK_URL` | Optional. A Teams, Slack or automation webhook that is pinged with the reference of each new enquiry. Not connected by default |

`docs/HANDOVER.md` covers first-time set-up and day-to-day use. `docs/LAUNCH.md` lists what must be supplied before the site goes live.

## Changing what the site says

Edit the files in `src/content`. `pilot.ts` is the offer; the home page, the offer page, and the proposal draft in the pipeline all read from it, so they cannot drift apart. `os.ts` is what the site says about Lawgistics OS. `proof.ts` holds people, client stories and activity, all empty until real ones exist. `site.ts` holds contact details and the registered business details.

Three rules are enforced by review rather than by code, so please keep them:

1. Nothing is stated that is not true and checkable. No invented clients, numbers or capabilities.
2. Nothing about Lawgistics OS is described as available until a firm is using it on live work.
3. No price is published until commercial terms have been approved.
