# The daily engine

The engine finds new judgments, checks them with the legal gate, scores them, and drafts the best few as articles for a person to write up, check and approve. It is in `src/engine/`. The workspace page is `/admin/engine`.

What it never does:
- It never publishes. Every article it makes stops at Draft. It never moves an article forward.
- It never collects from a source whose permission has not been recorded.
- It never sends a judgment to an AI unless the owner has recorded that AI use is allowed for that source, and the legal gate has let the judgment through.

The legal gate is described in `docs/LEGAL_GATE.md`. Read that first.

## Before it runs

The engine does nothing until all of these are true:

1. An owner has applied the legal gate to existing articles on `/admin/engine` (see "The first application" in `docs/LEGAL_GATE.md`).
2. `ENGINE_ENABLED=1` on the server.
3. The edition is listed in `ENGINE_EDITIONS`.
4. At least one source of that edition is a feed (RSS or Atom), switched on, with permission "Automatic collection allowed".

No source is set up that way when the system starts. Every source starts as "Not recorded" or "Refused". So until an owner records a permission, a run collects nothing, and the engine only works on judgments people paste in.

## How a day runs

The server checks every 5 minutes. Each edition in `ENGINE_EDITIONS` runs once a day, at `ENGINE_RUN_AT` or later in that edition's own time zone (Malaysia: Asia/Kuala_Lumpur; Australia: Australia/Sydney). If the server was down at that time, the run happens at the first check after it comes back that day. It never runs twice in a day.

A run:

1. **Takes the edition's lock.** One run per edition at a time, even across processes. The lock lasts 30 minutes.
2. **Collects.** From each feed source of the edition that is switched on and allowed: the feed is read (15 seconds and 5 MB at most, 50 items at most), over https, from the source's own hosts only, with at most 3 redirects, each checked. Each item's judgment page is fetched (20 seconds and 10 MB at most) and kept only when it is a web page or plain text. A link to any other host is never fetched: the item is held by the SOURCE rule. A judgment already held is not taken twice.
3. **Gates** every new candidate on its whole text, before anything else. A block finding holds it ("Blocked") until a lawyer releases it.
4. **Scores** the rest (see "Triage").
5. **Drafts** the highest scoring candidates, up to `engine_daily_limit` (3 unless changed).
6. **Re-gates** the edition's live articles. A new block, redact or lawyer finding takes an article down.
7. **Clears the text** of candidates rejected or dismissed more than 30 days ago.
8. **Records** what it did on `/admin/engine`: how many were collected, held, scored and drafted, with any errors.

A run stops starting AI calls after 25 minutes. A run that finishes normally is "finished"; one cut short is "stopped"; one that broke is "failed". After a restart, a run left open is marked "interrupted", and any candidate left half drafted goes back to "Triaged".

Separately, once a day and whatever `ENGINE_ENABLED` says, every live article is re-gated and old candidate text is cleared. The re-gate does nothing until the legal gate has been applied.

## Sources and permissions

Each source has one permission, recorded by an owner on `/admin/engine/sources` with a note saying who granted it and where it is written down.

| Permission | What it allows |
| --- | --- |
| Not recorded | Nothing. Judgments from it are held by the SOURCE rule. |
| Automatic collection allowed | The engine may read its feed. People may paste judgments from it. AI may be used only if "AI allowed" is also ticked. |
| A person may enter judgments from it | People may paste judgments from it. The engine does not collect. AI is never used on it. |
| Refused | Nothing, ever. |

AI is used on a judgment only when all three are true: the AI is configured (`ANTHROPIC_API_KEY`), the source has "Automatic collection allowed", and "AI allowed" is ticked for it. Otherwise the engine scores by its own rules and drafts a skeleton.

The sources the system starts with. The notes come from search extracts of each source's own pages; no page was read in full. Confirm each before you record a permission.

| Source | Edition | Kind | Starts as | Research note |
| --- | --- | --- | --- | --- |
| Entered by an editor from a copy they hold | any | by hand | Not recorded | Record what may be done with judgments entered by hand. |
| Judiciary e-Judgment portal | MY | by hand | Not recorded | The Judiciary's copyright notice (kehakiman.gov.my/en/copyright) appears to forbid copying without written consent. No terms on automated access or AI were found. robots.txt was not read. Ask the Office of the Chief Registrar. |
| Judiciary press summaries (Ringkasan Media) | MY | by hand | Not recorded | Same copyright notice as the e-Judgment portal. |
| Federal Court of Australia judgments | AU | RSS feed | Not recorded | The Court's copyright statement appears to allow reproducing judgments unaltered with acknowledgement, and commentary marked as ours. No AI clause was found. robots.txt was not read. The feed address, `https://www.judgments.fedcourt.gov.au/rss/fca-judgments`, has not been confirmed. |
| High Court of Australia | AU | by hand | Not recorded | No site terms were found. Confirm before use. |
| NSW Caselaw | AU | by hand | Not recorded | Reuse appears to depend on keeping robots from indexing reproduced decisions and keeping party names out of link text. That conflicts with publishing for search. Ask before indexing summaries. |
| AustLII | AU | by hand | Refused | Its usage policy forbids AI use of its materials, including summarising, and excludes automated agents from its case law. Never use with AI. |
| Queensland Judgments | AU | by hand | Refused | Its terms forbid robots and scraping without written consent. |
| Federal Circuit and Family Court | AU | by hand | Refused | Family law judgments are restricted (Family Law Act s 114Q). A licence is needed case by case. |

Notes:
- The Copyright Act 1987 (MY) appears to exclude judicial decisions from "literary work". The Judiciary's site notice still claims its pages. Get the Judiciary's answer in writing before automating anything.
- A feed address must be https. The allowed hosts must include the feed's own host. Changing the feed address resets the allowed hosts to that host unless you give others.
- A refused source can be changed only by an owner recording a new permission with a note.

## Pasting a judgment (intake)

`/admin/engine/intake`. Any signed-in user. The source must allow people to enter judgments from it.

The form asks for the full judgment text, including the cover page and the orders, and three header fields the gate needs: the restriction or notice the judgment shows ("None shown" if none), the file number or numbers ("None shown" if none), and the parties as the judgment names them. Citation, case name, court and decision date are optional; the engine reads them from the text where it can.

A link is never fetched from this form. A candidate with a link and no text is held by NO_TEXT until someone pastes the text. The same text pasted twice for one edition gives one candidate.

The candidate is gated at once. If the gate lets it through, it is drafted in the background and the page says so.

**For a court update written by hand**, open the article and use "Run the legal gate on the judgment". It makes a linked candidate from the pasted judgment and copies its findings to the article as checks. This is how a hand-written court update clears NO_JUDGMENT_GATE.

## Triage

Every score is 0 to 5, with a reason.

- **relatable** (counts 3 times): how many readers could face the same situation. Decisions only about costs, time limits or pleadings score low.
- **searchable** (counts twice): everyday subjects people search for (work, renting and property, consumers, scams, business).
- **brand** (counts twice): 5 when a name in the owner's "Known names" list is a party, 3 for any other company, 0 otherwise.
- **fresh** (counts once): 5 for a decision up to 3 days old, falling to 0 at 60 days. 2 when the date is not known.

The total is out of 40. A new candidate under `engine_min_score` (16 unless changed) is "Rejected"; the rest are "Triaged".

With AI allowed, the AI gives the relatable, searchable and brand scores from the case details and the first 10,000 characters of the judgment. Freshness is always worked out in code. If the AI call fails, the rules score stands and the error is recorded.

## Drafting

The gate runs again first. Any block finding a release does not cover sends the candidate back to "Blocked", and nothing goes to the AI.

The AI drafts only when AI is allowed for the source and the full judgment was read. It sees the whole judgment up to 150,000 characters; a longer one is sent as its first 120,000 and last 30,000 characters. Each call has a 90 second limit and one retry. The prompt carries the gate's instruction for each finding, and any instruction a lawyer added at release.

Without AI, or without the full text, the article is a skeleton: the case details filled in, the text left for a person, and a warn check that starts "Needs writing" and says why (no AI configured, no AI allowed for the source, or no full judgment text).

Either way:
- the case name, citation, court and decision date come from the candidate, not from the AI;
- the procedural stage is set from the court's level, not chosen by the AI;
- the public case name is left blank when a party is a private person, or the case involves a child, a family matter, a sexual offence, a protected person or a pseudonym;
- the gate runs on the draft, and every finding becomes a check on the article;
- an AI draft carries a warn check, AI_DRAFT, and is marked as AI-assisted. Once published, the page and the RSS item say: "AI-assisted summary. A first draft was written with AI from the court's published judgment. A person read it against the judgment, and a named editor approved it before publication."

The article then goes through the usual stages: Source checked, Reviewed, Scheduled, Published, each needing a person.

## Release

On `/admin/engine/candidates/<id>`. Lawyer only. A release needs:
- a note saying why;
- "What may not be published", one item per line. It is saved as an entry in the restrictions register, linked to the candidate, with its citation as the case reference. Every draft from that judgment, and every live article, is checked against it.
- optionally, an instruction for the drafting prompt.

The release covers only the block findings that existed at that moment. A dismissal (any signed-in user) needs a reason.

## The restrictions register and court media lists

The register (`/admin/restrictions`) holds suppression and non-publication orders and notices. An entry in force that matches a judgment, article, social draft or library entry is a REGISTER finding. A judgment is checked against the entries of both editions, because the edition an editor picks does not change which court made an order. The intake form has no edition chosen in advance: the editor picks the one for the court that gave the judgment.

The register is only as good as what goes into it. Join the court media lists below and enter every notice the day it arrives.

**To enter a notice:**
1. Open `/admin/restrictions` and choose the edition.
2. Court: the court that made the order.
3. Case reference: the citation and file numbers, one per line. These match exactly.
4. Terms: the names and words the order protects, one per line. A whole term blocks; one word of four or more letters of it raises a lawyer check. A single short word needs a second tick.
5. The order: paste or summarise what may not be published.
6. Where it came from (for example the court's media email of a given date), and the date received.
7. Read the preview of which live articles it takes down, tick to confirm, and save.

Any signed-in user can add an entry. It has no expiry until a lawyer sets one. Only a lawyer can set an expiry or remove an entry.

**Court media lists.** These contacts come from search extracts. Confirm each with the court before relying on it.

| Court | How to get notices |
| --- | --- |
| Federal Court of Australia | The media mailing list (Media-FCA@fedcourt.gov.au), and case alerts on the Commonwealth Courts Portal. There is no central register of orders. |
| Supreme Court of NSW | The opt-in list for non-publication orders made, varied or revoked (media@courts.nsw.gov.au). The District Court, Local Court and Land and Environment Court have their own media contacts. |
| Victoria | Supreme Court: nominate an email for Open Courts Act notices (practice note SC GEN 9). County Court: media accreditation, which brings suppression order emails. Magistrates' Court: mcvmedia@courts.vic.gov.au. |
| Queensland | Accredited media nominate an email for orders (Magistrates Courts practice direction 10 of 2025), through mediaSDC@justice.qld.gov.au. |
| Western Australia | Media accreditation through courtmedia@justice.wa.gov.au, and the Sheriff's Office suppression order registry. |
| Malaysia | No public register of gag orders was found. Ask the court registry and your lawyer how notices reach publishers. |

Accreditation schemes are usually for working journalists. Whether this publication qualifies is for the owner to find out.

## Settings

In the workspace, owner only (`/admin/settings`, the engine section):

| Setting | What it does | Default |
| --- | --- | --- |
| Known names (`known_brands`) | Companies and bodies that score 5 for brand when they are a party. One per line, up to 200. | empty |
| Known bodies (`known_bodies`) | Names the gate treats as organisations, not private people (for example an acronym such as LHDN or ASIC). One per line, up to 200. Add only public bodies and companies. | empty |
| Articles drafted per run (`engine_daily_limit`) | 0 to 20. | 3 |
| The minimum triage score (`engine_min_score`) | 0 to 40. | 16 |

Kept by the system (do not edit by hand): `gate_applied_at`, `gate_rules_hash`, `auto_flag_keys_at`, `engine_lock_MY` and `engine_lock_AU`, `engine_last_run_MY` and `engine_last_run_AU`, `engine_last_regate`.

Environment variables (in `.env`). A value the server cannot read stops it from starting, with a message saying which.

| Variable | What it does | Default |
| --- | --- | --- |
| `SITE_EDITION` | `MY` or `AU`: the only edition this site schedules and publishes. Articles of the other edition can be drafted and reviewed here, but not scheduled or published. The Court Edit shows only when this is `MY`. | `MY` |
| `ENGINE_ENABLED` | `1` runs the daily engine; `0` leaves it off. Turn it on only after the legal gate has been applied. | `0` |
| `ENGINE_EDITIONS` | A comma-separated list of `MY` and `AU`: the editions the engine runs for. | `MY` |
| `ENGINE_RUN_AT` | The daily time, `HH:MM` in 24 hours, in each edition's own time zone. | `07:00` |
| `ANTHROPIC_API_KEY` | Turns on AI scoring and drafting, for sources that allow it. Run `npm install` first. | empty |
| `DRAFTING_MODEL` | The AI model the drafting uses. | see `.env.example` |

## From the command line

Use the same `DATA_DIR` as the server, for example `node --env-file=.env --disable-warning=ExperimentalWarning scripts/engine.js --edition MY`.

- `npm run engine -- --edition MY` runs once now. Add `--dry-run` to see what a run would do without fetching, calling the AI or changing anything. A real run needs the legal gate applied. Exit code: 0 when it finished, 1 on a problem, 2 when another run holds the lock.
- `npm run gate:report` lists what the legal gate would raise on every article and which live articles would come down. It changes nothing. Add `-- --json` for JSON.
- `node scripts/gate.js` runs the gate on JSON from stdin. See `docs/LEGAL_GATE.md`.

## What the owner must decide

- **Permissions.** Which sources may be used, how, and with AI or not. Write to each source and keep the answer. Record it on `/admin/engine/sources`.
- **A lawyer.** Who reviews held stories. Without an account marked as a lawyer, nothing held can move on.
- **Court media lists.** Which lists to join, and who enters their notices in the register every day.
- **Editions.** Whether the Australian edition is drafted here at all, and where it would be published. This build does not assume one hub site or separate country sites.
- **Volume.** How many drafts a day (`engine_daily_limit`) and the minimum score (`engine_min_score`).
- **The open choices in `docs/LEGAL_GATE.md`**, under "Decisions for the owner".
- **The drafting model.** `DRAFTING_MODEL` has a default in the code and in `.env.example`. Check it is the one you want.

## Out of scope

Not built, by decision:

- The daily email "The Brief". The newsletter page promises readers it never emails daily, and the name is taken.
- Posting to social media, and reels. Social drafts are written for a person to post.
- Separate country sites or a hub domain.
- An export to the Australian site.
- Paid alerts.
- Collectors for portals other than RSS and Atom feeds, and for any source without a recorded permission.

The Lawgistics Australia site and its daily scheduled task are not changed. `scripts/gate.js` is ready for that task to call; until it does, its notes have not passed this gate.
