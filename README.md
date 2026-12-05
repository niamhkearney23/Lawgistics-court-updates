# lawgistics.my

A static site on Netlify. The pages are plain HTML, CSS and JavaScript. The one build step writes the Malaysian Law News case pages, `sitemap.xml` and `llms.txt` from the data file, and it needs only Node 20 and no packages.

This file is never served: `_redirects` blocks it with a 404.

## Malaysian Law News: the case library

`court-updates.html` is the searchable list. Every case in `assets/data/court-updates.js` also has its own page at `/case/<case-number-slug>`, for example `/case/wa-23ncvc-106-12-2025-1`, and `/case/` lists every decision.

### What a case page holds

- The case name and case number in the title and heading.
- An "In short" box: the question the decision answers, a one-sentence answer, then the court, the judge and the date.
- The summary, the key point and the plain-English version.
- A link to the eJudgment portal, and three related decisions.
- A label that reads "AI-drafted, pending lawyer verification" until `reviewedBy` holds a name, and "Reviewed by <name>" after that.
- "General information only, not legal advice." on every page.
- A canonical URL, and three structured-data blocks: `BreadcrumbList`, `ScholarlyArticle` (case number, court, date, the judge only when a single judge sat, the judgment link as its citation) and `FAQPage` (the question and its one-sentence answer).

`index.html` also carries a `WebSite` block with a `SearchAction` that points at `court-updates.html?q=`, and `court-updates.html` reads `?q=` on load.

### The build

Netlify runs `node tools/build.mjs` on every deploy (`netlify.toml`). It reads `assets/data/court-updates.js` and writes, into the published folder:

| Output | Content |
| --- | --- |
| `case/<slug>.html` | one page per published case |
| `case/index.html` | every decision, as one list |
| `sitemap.xml` | the site's pages, `/case/` and every case page |
| `llms.txt` | a short guide for AI readers, with a "Malaysian Law News: every decision" section linking every case page |

These four are generated and gitignored. `node tools/build.mjs --check` does a dry run and writes nothing outside a temporary folder. `--out DIR` and `--data FILE` change where it writes and what it reads.

The build refuses, and the previous deploy stays live, when any of these is true:

- an identity-number pattern (NRIC, passport) appears in any field;
- two cases would get the same page address;
- a question or answer breaks its rules (below);
- a question and answer are present and nobody has reviewed them;
- a case has no case number or title, or `judgmentUrl` is not an https address on `kehakiman.gov.my`.

It warns, without failing, about a missing court or summary, a date it cannot read, and a judge named inside a question or answer.

`assets/js/case-lib.js` is the one shared library for the case-page address, the search, the related-case choice and the question and answer rules. The browser and the build both load it, so a page and a search result cannot disagree about a case's address.

### Search

The box matches a case's own fields: name, case number, court, judge, category, outcome, summary, key point, the plain-English version, question and answer. It does not match link text. Every word you type must match the start of a word in the case, so `ahmad a` finds "Ahmad bin Ali" and `mad` does not match inside "Ahmad". Punctuation separates words, whether it is typed or typographic (a curly apostrophe, an en or em dash, a zero-width space), so `Dato' Dr Ghazali` finds "Dato’ Dr Ghazali" and the case number `WA-23NCvC-106-12.2025` is found by `106`, by `23ncvc 106` and by the whole number. (`ncvc` alone does not match: the word there is `23ncvc`.)

### The data fields

Each entry in `CU_DATA.cases` has `title`, `suit` (the case number), `court`, `coram`, `date`, `dateRaw`, `category`, `outcome`, `summary`, `keyPoint`, `plain` and `reviewedBy`. These are optional:

| Field | Meaning |
| --- | --- |
| `question` | What the decision answers: fewer than 12 words, one line, ending in "?". |
| `answer` | One sentence that answers the question by itself (who, what was decided, why), 14 to 70 words. Never a bare outcome such as "Appeal dismissed." |
| `qaReviewedBy` | Who checked the question and answer, when that was done separately from the case. |
| `judgmentUrl` | A direct link to the judgment, only if you have a stable one: one https address on `kehakiman.gov.my`, with no spaces and no sign-in details (the build refuses anything else). Otherwise pages link to the eJudgment search page and say to paste the case number. |
| `withheld` | A reason. The case then has no page and is left out of the list, the leaderboard, the sitemap, `llms.txt` and the related cases. It hides the case from the site's pages only: the record is still in `assets/data/court-updates.js`, which is served as a file. A case that must not be public at all has to be deleted from that file. |

A case with no question and answer shows its outcome in the "In short" box and carries no `FAQPage` block. A question and answer go live only when `reviewedBy` or `qaReviewedBy` has a name.

## Rules that do not change

- Every field comes from the judgment itself, never from memory. If the text is unreadable the field is left empty.
- No NRIC or other identity number, anywhere.
- Criminal matters are skipped (`SKIP_CATEGORIES` in `tools/daily-updates.py`), and so is anything involving a child and anything under a suppression, anonymity or in-camera order.
- Only the parties in the case title are named. Everyone else is described by role. The pages do not promise this, because a program cannot check it: `tools/audit-published.py` flags the likely breaches in what is already live, for a lawyer to look at.
- "General information only, not legal advice." stays on every page.
- Nothing is published without a named reviewer. No tool in this repository sets `reviewedBy`.

`tools/safety-patterns.json` holds the identity-number, child and suppression patterns. The build and the Python tools both read it. They cover the usual ways a number is written (NRIC with dashes, spaces or full stops, the Malay labels, a passport written "is" or with a space in the number), English and Malay words for a child, a stated age under 18, a next friend or litigation guardian, and the usual wordings of an anonymity or non-publication order; a title made only of initials is treated as anonymised. These checks are mechanical: they catch a pattern, and they cannot tell whether a summary is true. That is the reviewing lawyer's job.

## Drafting and publishing

Two commands, and a person between them.

```
python3 tools/daily-updates.py "<folder of judgment PDFs>"   # drafts only
python3 tools/publish-updates.py --review                    # a lawyer reads each draft and approves it
python3 tools/publish-updates.py --deploy                    # writes the data, builds the pages, deploys
```

`daily-updates.py` reads the PDFs and, for each one, in this order: skips criminal matters; skips anything that matches the child or suppression screen, before any model sees the text; asks the model for the fields, including `question` and `answer`; empties any field that holds an identity number; empties a question and answer that break their rules and keeps the reason; flags a name that is not a party. `--dry-run` extracts and screens without calling the model. It needs `ANTHROPIC_API_KEY` or the key file at `~/.lawgistics-secrets/.anthropic-key`. `LAWGISTICS_MODEL` overrides the model for one run.

A case is "already live" or "already queued" when its page address matches, not its raw case number, so `WA-25-179-06.2023` and `WA-25-179-06/2023` are one case (a `(1)` suffix makes a different case, as it does on the site). A working file that is damaged, or the wrong kind of JSON, stops the command with a message before anything is written, instead of being replaced by an empty one. A model reply that is not a JSON object, or a field that is not text, is an error or an empty field with a note, never a crash or a stored list.

`publish-updates.py` publishes only drafts whose `reviewedBy` holds a name, and it checks every draft again first. `--approve <case number> ... --by "Your name"` approves the cases you name, without the prompts. There is no "approve everything" form. A draft with an identity number, a broken question or answer, or text that matches the screen is refused with the reason.

`tools/drafts/` holds the working files: `pending.json` (the queue), `skipped.json` (case numbers and the reason a judgment was left out, never any text), `processed.json` (which PDFs have been seen) and `REVIEW.md` (a readable copy of the drafts in the latest run).

### Question and answer for the cases already live

The 106 cases published before `question` and `answer` existed were queued as drafts with `tools/backfill-qa.py --import`. They are drafts of the second kind in the queue, `qa-backfill`. They were written from each case's published summary, not from the judgment, and each says so (`qaSource`) and carries the quotes it rests on (`qaBasis`). Approving one adds `question`, `answer` and `qaReviewedBy` to the live case. It does not change the case's own `reviewedBy`, and it never overwrites a question and answer that is already there. Cases whose own text matches the child or suppression screen were not given a draft and are listed in `tools/drafts/skipped.json`.

`python3 tools/backfill-qa.py --status` shows how many are done.

`python3 tools/audit-published.py` is a read-only check of everything already live: identity numbers, text that matches the child or suppression screen, people named who are not in the case title, and a judge named in the text. It changes nothing. Run it with `--strict` to make it exit 1 when anything is flagged. A flag is a place for a lawyer to look, not a finding.

## Scheduled drafting

`.github/workflows/draft-updates.yml` runs `tools/scheduled-drafts.py` at 06:37 Malaysia time on weekdays, and on demand from the Actions tab. It:

1. reads the PDFs in a private judgments repository;
2. drafts at most 20 new ones (the `max_drafts` input changes that for a manual run);
3. writes the drafts to a new `drafts/<date>-<id>` branch and opens a pull request;
4. stops there.

A drafts file that is damaged or the wrong kind stops the job before any model call. A run that drafted nothing because every model call failed ends red (`::error::`), so a bad key or an empty balance is noticed; a failed call is tried again next time. A case that earlier left a placeholder (a scan awaiting OCR, or a failed call) gets its real draft in place of the placeholder; an entry a person has touched is never replaced, and the PDF is then recorded as already drafted, not as drafted.

It never pushes to the default branch and never changes the live site. Before it commits, the script checks that it changed only the four files in `tools/drafts/`, that `assets/data/court-updates.js` is byte for byte the same, and that no draft it added or touched carries a reviewer. If any check fails it commits nothing and leaves no branch. While a drafts pull request is open it does nothing, so the same judgments are not drafted twice. A lawyer approves in the branch (`publish-updates.py --review`), commits, and merges. Merging is what publishes, because Netlify then builds the new data.

The PDFs are never committed to this repository. A judgment can involve a child or a suppressed matter, and the screen only catches what its patterns describe.

### One-time setup

1. Create a **private** repository for the PDFs, for example `lawgistics-judgments`. The owner drops PDFs into it from github.com ("Add file", "Upload files"), in any folders. The existing "Court Case as at DD.MM.YY" folder names work as they are.
2. Create a fine-grained personal access token with read-only **Contents** access to that one repository.
3. In this repository's Settings, under Secrets and variables, Actions, add:
   - `ANTHROPIC_API_KEY`
   - `JUDGMENTS_REPO`, as `owner/name`
   - `JUDGMENTS_TOKEN`, the token from step 2
4. In Settings, Actions, General, Workflow permissions, tick "Allow GitHub Actions to create and approve pull requests".
5. The workflow only runs on schedule from the default branch. After merging, run it once by hand from the Actions tab and read the pull request it opens. If the step that opens the pull request fails (the usual cause is step 4 not being ticked), the job deletes the branch it pushed and says so, so a run after the fix starts clean.

Nothing in the workflow runs until step 3 is done: its first step fails with a message naming the missing secret.

### Where the judgments come from

The brief was a shared folder the owner drops PDFs into, or the eJudgment portal "if its terms allow".

I checked what the Judiciary publishes about the portal on 5 December 2026 and could not find terms that allow automated access or AI use of it. What I read:

- `ejudgment.kehakiman.gov.my/robots.txt` does not exist (404).
- The portal's search page and result list carry no terms of use, copyright notice or captcha text, and link to none.
- `www.kehakiman.gov.my/ms/penafian` (the disclaimer) says the Office of the Chief Registrar of the Federal Court of Malaysia is not liable for loss from using information obtained from the portal. It says nothing about automated access.
- `www.kehakiman.gov.my/ms/polisi-privasi-keselamatan` (the privacy and security policy) is written for the Judiciary's own website. It forbids hacking and attempts to hack the website, and it says a site that needs a link to the Chief Registrar's Office website, or the reverse, must have the Head of Department's permission.
- The portal's root address redirects to `cms2.kehakiman.gov.my/CommonWeb`. I could not read that address from where this work was done, so any terms that sit there are unread.

Silence is not permission, and the one policy that does speak of access is a prohibition on hacking. So the eJudgment portal is not read by any code here, and **the PDF folder is the source.** I did not build a scraper.

Two things are worth a written question to the Office of the Chief Registrar (Pejabat Ketua Pendaftar): whether automated retrieval of judgments from eJudgment, and sending their text to an AI service, are allowed; and whether the policy's linking clause covers the links to eJudgment that the case pages carry. Those links are ordinary hyperlinks to the portal's public search page. If the answer is yes to the first, the job's `--inbox` folder is the one place to change: a fetch step that fills a folder is all it would need.

### What the job sends to a third party

The text of each judgment that passes the screen is sent to the Anthropic API to be summarised. Judgments skipped as criminal, child or suppression matters are never sent. The title and court from the header, and the model's draft, are in the pull request, which is in a private repository.

## Tests

```
node --test tests/*.test.mjs                      # search, case pages, structured data, build gates
python3 -m unittest discover -s tests -p "test_*.py"   # drafting, publishing, backfill, the scheduled job
node tools/build.mjs --check                      # the real data builds
```

The same question-and-answer fixtures (`tests/fixtures/qa-cases.json`) run in both languages, so the page, the build and the drafting tools cannot disagree about what a valid pair is. The Python tests need PyMuPDF (`pip install pymupdf`). They use synthetic judgments made on the fly, and the scheduled-job tests run the real script against a throwaway git repository with a stand-in remote and a stand-in `gh`. A guard fails the suite if any test touches the real `tools/drafts/` or the live data file.

`tests/browser.mjs` loads every case page, the index and the list at 375 and 1440 pixels wide, checks for console errors and sideways scroll, and exercises search, `?q=` and the card links. It needs Playwright (`NODE_PATH=<folder with playwright> node tests/browser.mjs`). `.github/workflows/ci.yml` runs the first three on every pull request.

## What has not been verified

- A real run of the workflow on GitHub. It needs the workflow on the default branch and the secrets above. The script was run end to end locally against a bare remote with a stand-in `gh`, and the real `gh api` call was not exercised.
- Real model output. The tests use a stand-in model (`--stub-model`); the prompt and the checks around it are in `tools/daily-updates.py`.
- The structured data was checked against the schema.org vocabulary's types, not with Google's Rich Results Test, which needs the page to be public.
