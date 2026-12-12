# The legal gate

The legal gate is a set of checks that runs on every judgment the engine collects, on every article, on every social draft and on every entry the Court Edit shows from the case library. It looks for signs that a story may be restricted or risky to publish, and holds the story for a person when it finds one.

**The gate finds signals. It never makes a legal conclusion.** A finding means "a person must look at this". A story with no findings is not cleared for publication: nothing publishes without a named person's approval, as before. The gate is a safety net under the editorial workflow, not a replacement for it.

The code is in `src/gate/` (pure functions, no database and no network). The rules, with their legal basis, are also listed in the workspace at `/admin/engine/rules`.

## How it decides

Every finding has one severity.

| Severity | On a judgment the engine collected (a candidate) | On an article |
| --- | --- | --- |
| block | The candidate stops at "Blocked". It is not scored, not sent to AI and not drafted. Only a lawyer can release it. | A check only a lawyer can resolve. A live article is taken down at once (back to Reviewed, approval withdrawn). |
| redact | Drafted with an instruction not to identify the people concerned. | A check only a lawyer can resolve. A live article is taken down. |
| lawyer | May be drafted. | A check only a lawyer can resolve. A live article is taken down. |
| warn | No effect on the candidate. | A check any editor can resolve with a note. It never takes an article down. |

Open checks block review, scheduling and publishing, as before.

**Fail closed.** When the gate cannot check something, it holds the story:
- a rule that fails to run gives a block finding (GATE_ERROR) instead of an error page;
- a judgment the gate has not read in full is held (NO_TEXT);
- an unknown severity is treated as block;
- when an article's checks cannot be read, the public case name is left out.

**Sticky checks.** Most rules that describe the case itself are sticky. When a sticky block, lawyer or redact check stops being detected (for example because someone reworded the text), it is not deleted. It is marked "No longer detected in the text; a lawyer confirms" and stays until a lawyer resolves it. Checks from non-sticky rules disappear when the text no longer trips them. The table below says which rules are sticky.

**A lawyer's clearance holds for the text the lawyer saw.** When any public field changes after a lawyer resolved a block, lawyer or redact check, and the gate still finds what the check was about, it is raised again ("Changed since a lawyer cleared it on ..."), and a live article comes down. This includes the checks copied to the article from the judgment. One change does not ask again: before the first publication, the address is set from the headline the lawyer read, after the gate has passed it.

**Releases.** A lawyer can release a blocked candidate. The release needs a reason and a list of "What may not be published", which is saved in the restrictions register, so every draft written from that judgment is checked against it. The release covers only the block findings that existed when it was given. A new block finding later sends the candidate back to Blocked. A release never lets the AI draft from a judgment the gate has not read in full.

## Where it runs

- On each judgment the engine collects or a person pastes, before anything is scored or sent to AI.
- On the AI draft, before the article is saved.
- On every article edit and every move between stages.
- Before a scheduled article goes live.
- On every live article of an edition when a restriction is added, on every live article once a day, and on every live article after a server restart when the rules have changed.
- On social drafts when they are generated, edited and marked reviewed. A social draft with an open block or lawyer finding cannot be marked reviewed. When an article is taken down, its social drafts go back to unreviewed.
- On each library entry before the Court Edit shows it. An entry with a block finding is left off the site and listed on `/admin/engine`.

On an article, the gate reads every field the public can see: hook, headline, summary, what happened, the decision, why it matters, limits, the record, the next step, court, court place, case name, case reference, SEO title and description, image alt text, image credit, image licence, image source, image file name, the byline, the address (slug), source titles, source links and source notes, and correction and update notes.

Until an owner has applied the gate to existing articles (see "The first application" below), only edits and moves of an article run the gate. The bulk re-checks do nothing.

## Who can do what

"Lawyer" means an active account an owner has marked as a lawyer, with a note saying what was checked (for example, a practising certificate), and whose holder has chosen their own password. The system records the note. It does not check it.

A password an owner sets when adding a user is temporary. At the first sign-in the person must choose their own, and until they do the account opens nothing but that page and sign out, and its lawyer status does not count. There is no way for an owner to set or reset someone else's password, so no owner holds a password that can clear a check as a lawyer. Choosing a new password signs out every other session of the account. Accounts that existed before this rule must also choose their own password at their next sign-in. The account named by `ADMIN_EMAIL` is the exception while `ADMIN_PASSWORD` is set, because its password comes from the server. An owner who signs in with the temporary password before the person does could still choose the password themselves; the person would then find they cannot sign in, and the time the password was chosen is recorded. Give the temporary password in person or by a separate channel, and ask the person to sign in straight away.

Sign-offs are recorded by name, so a name must be one a reader can tell apart from every other. A new account's name, and `ADMIN_NAME`, may not contain hidden or direction characters (zero-width spaces and joiners, soft hyphens, direction marks and overrides), may not mix an alphabet with lookalike letters (Cyrillic, Greek, Armenian or Cherokee) with another alphabet, may not be a name the software signs with ("engine", "the legal gate", "scheduler" or "unknown"), and may not be the same as another account's name or look the same once case, spacing, punctuation, accents and lookalike letters are set aside. Latin letters with one other alphabet, such as a name written in both Latin and Chinese or Tamil letters, are allowed. Names are stored in Unicode NFC. A refused `ADMIN_NAME` leaves the account's name as it was, or uses the email address for a new account.

| Action | Who |
| --- | --- |
| Resolve a block, redact or lawyer check | A lawyer |
| Release a blocked candidate | A lawyer |
| Set or change the expiry of a register entry | A lawyer |
| Remove an entry from the register | A lawyer |
| Give a taken-down article a new address | A lawyer |
| Add users, make someone a lawyer, change roles | An owner |
| Record what may be done with a source | An owner |
| Change settings, including the engine settings | An owner |
| Apply the legal gate to existing articles | An owner |
| Add an entry to the register (with no expiry) | Any signed-in user |
| Log a complaint | Any signed-in user |
| Take an article down | Any signed-in user |
| Paste a judgment, draft or dismiss a candidate, start a run | Any signed-in user |
| Resolve a warn check | Any signed-in user |

An owner is not a lawyer unless an owner marks them as one. With no lawyer account, held stories cannot move on. That is by design, and the dashboard says so.

A check raised by hand has a minimum severity. Checks for a reporting restriction, anonymisation, a suppression order, a family matter, a child, a sexual offence, a criminal matter, a protected person, a restricted tribunal, a register match, a complaint or image identity are always at least lawyer level. Editors cannot lower them.

**Complaints.** A court order, a suppression or non-publication order and a lawyer's letter take the article down at once, raise a lawyer-level complaint check, and open a register entry filled in from the complaint for a person to complete and save. A takedown request and "other" raise a lawyer-level check, so a live article also comes down. A correction request raises a warn check.

## The rules

Key to "Runs on": J = the judgment (candidate), A = article, S = social draft, L = library entry. Every rule runs for both editions unless it says MY.

Every legal basis below is a working note for a lawyer. None is legal advice, and each must be confirmed (see "What a lawyer must confirm").

| Rule | What trips it | Severity | Sticky | Runs on | Basis (to confirm with a lawyer) |
| --- | --- | --- | --- | --- | --- |
| GATE_ERROR | A rule could not run. | block | yes | J A S L | Design principle: the gate fails closed when it cannot check something, to confirm with a lawyer |
| NO_TEXT | The gate has not read the full judgment: under 2,000 characters, none kept, or the read limit (10 MB) was hit. | block | yes | J | The gate can only clear text it has read; anything unread is held, to confirm with a lawyer |
| SOURCE | The judgment came from a source whose permission is not recorded, is refused, or does not allow how it was collected. On an article, only when it came from a candidate. | block | yes | J A | Copyright in the published judgment page and the source's terms of use; permission is recorded per source, to confirm with a lawyer |
| REGISTER | Matches an entry in force in the restrictions register: its citation, a file number, or a term. A judgment is checked against the entries of every edition, whatever edition it is entered under; an article, social draft or library entry against its own edition's and those for every edition. | block for a citation, file number or whole term; lawyer when only one word of 4 or more letters of a term matches | yes | J A S L | Orders recorded in the restrictions register; publishing in breach of a court order may be contempt of court, to confirm with a lawyer |
| SUPPRESSION | The judgment or draft mentions a suppression, non-publication, pseudonym or similar order, or a closed hearing (English and Bahasa Malaysia wording). | block | yes | J A S | AU: Court Suppression and Non-publication Orders Act 2010 (NSW), Open Courts Act 2013 (Vic), Federal Court of Australia Act 1976 (Cth) Pt VAA; MY: orders under the court's inherent jurisdiction; breach may be contempt of court, to confirm with a lawyer |
| FAMILY | Family, matrimonial, adoption or Syariah family proceedings. | block; lawyer for an Australian case name "X & Y" with no "v" | yes | J A L | AU: Family Law Act 1975 (Cth) s 114Q; Family Court Act 1997 (WA) s 243; adoption Acts; MY: Law Reform (Marriage and Divorce) Act 1976 and Islamic family law enactments (no express publication bar was found in the research; many applications are heard in chambers), to confirm with a lawyer |
| CHILD_COURT | A children's court, youth justice or child protection matter. | block | yes | J A L | MY: Child Act 2001 s 15; AU: Children and Young Persons (Care and Protection) Act 1998 (NSW) s 105, Children (Criminal Proceedings) Act 1987 (NSW) s 15A, Children, Youth and Families Act 2005 (Vic) s 534, Youth Justice Act 1992 (Qld), to confirm with a lawyer |
| CHILD_MENTION | A child or a minor is mentioned. | redact with a sign that a minor is involved, or when another child, family or sexual finding is above warn; a bare "the child" alone is warn | yes | J A | MY: Child Act 2001 s 15; AU: state and territory child publication restrictions, and the general law on identifying children, to confirm with a lawyer |
| SEXUAL | A sexual offence. | block | yes | J A | MY: Child Act 2001 s 15 for children; no provision protecting adult complainants was found in the research, so this is held as house policy; AU: Crimes Act 1900 (NSW) s 578A, Judicial Proceedings Reports Act 1958 (Vic) s 4, Evidence Act 1977 (Qld) s 103ZZN (the Criminal Law (Sexual Offences) Act 1978 (Qld) was repealed in 2025), Evidence Act 1906 (WA) s 36C, Crimes Act 1914 (Cth) s 15YR, to confirm with a lawyer |
| CRIMINAL | A criminal case, by its case name (for example "PP v", "R v", "DPP v", "Pendakwa Raya v"), court code, court name or practice area. | block | yes | J A L | Contempt of court (sub judice) and the risk of identifying complainants and witnesses; criminal cases are outside the publication's scope unless a lawyer releases them, to confirm with a lawyer |
| CRIMINAL_MENTION | The text describes a charge, an accused person, a conviction or a sentence. | lawyer | yes | J A | Contempt of court (sub judice) and defamation: a person charged is presumed innocent, to confirm with a lawyer |
| PROTECTED | A protected witness, a trafficking victim, a security or official secrets case, or (in Australia) a protection visa or migration matter. | block | yes | J A L | MY: Witness Protection Act 2009, Anti-Trafficking in Persons and Anti-Smuggling of Migrants Act 2007, Security Offences (Special Measures) Act 2012, Official Secrets Act 1972; AU: Migration Act 1958 (Cth) s 91X, to confirm with a lawyer |
| RESTRICTED_PROCEEDING | The decision is itself a guardianship, mental health, coronial, working with children or domestic violence proceeding. | block | yes | J A L | AU: Guardianship Act 1987 (NSW) s 101; Civil and Administrative Tribunal Act 2013 (NSW) ss 64, 65; Mental Health Act 2007 (NSW) s 162; Coroners Act 2009 (NSW) s 75; Domestic and Family Violence Protection Act 2012 (Qld) s 159; Family Violence Protection Act 2008 (Vic) s 166, to confirm with a lawyer |
| TRIBUNAL | Guardianship, mental health, coronial, domestic violence or sexual harassment tribunal material is mentioned. | lawyer; a suicide or self-inflicted death is warn, and block in coronial proceedings | yes | J A | AU: Guardianship Act 1987 (NSW) s 101, Mental Health Act 2007 (NSW) s 162, Coroners Act 2009 (NSW) s 75; MY: Domestic Violence Act 1994 (no publication provision was found in the research), to confirm with a lawyer |
| APPEAL_PENDING | The text says an appeal has been filed or is pending, or leave to appeal was granted. | lawyer | yes | J A | Contempt of court (sub judice) and fairness of reporting: a decision under appeal may change, to confirm with a lawyer |
| FIRST_INSTANCE | A decision below the final court that is less than 60 days old, or undated. | warn | no | J A | Appeal periods (usually 14 to 30 days, longer with leave); fair reporting of a decision that may change, to confirm with a lawyer |
| STAGE_LEVEL | The article's stage claims more finality than the court's level allows. The stage is set from the court, not chosen by a person or the AI. | lawyer | no | A | Fair and accurate reporting, to confirm with a lawyer |
| INTERLOCUTORY | An interim or interlocutory decision: the proceedings are still running. | warn | no | J A | Contempt of court (sub judice): reports of continuing proceedings must not prejudice the trial, to confirm with a lawyer |
| PRIVATE_PARTY | A party in the case name is a natural person. The public case name is then left off the page. | warn; redact when there is any child, family, sexual offence, protected person or pseudonym finding | yes | J A | Privacy and defamation risk in naming private individuals; the journalism exemption in the Personal Data Protection Act 2010 (MY) s 45(2)(f) needs a reasonable belief that publication is in the public interest; court-report privilege, to confirm with a lawyer |
| PSEUDONYM | The court anonymised a party: initials, a pseudonym or a redaction. | lawyer | yes | J A L | The court's anonymisation, and any order or statute behind it, binds what may be published, to confirm with a lawyer |
| NAME_IN_DRAFT | A natural-person party's name, or a word of it, is in a public field. | block | no | A S | Privacy and defamation risk in naming private individuals, and the identification of protected people, to confirm with a lawyer |
| HONORIFIC_NAME | A title before a name (Datuk, Encik, Mr, Dr and others), or a Malay or Indian name form, in a public field other than the byline. | lawyer | no | A S | Privacy and defamation risk in naming private individuals, to confirm with a lawyer |
| PII_DRAFT | An identity card number, phone number, email address, street address, vehicle number or date of birth. | block in a public field; warn in the judgment text, with the details not shown | no | J A S | Personal Data Protection Act 2010 (MY); Privacy Act 1988 (Cth); misuse of personal details, to confirm with a lawyer |
| SENSITIVE_3R | MY only. Race, religion or royalty (3R), or sedition. Royal and religious words inside the names of places and institutions do not count. | lawyer | yes | J A | Sedition Act 1948; Penal Code ss 298A and 505; Communications and Multimedia Act 1998 s 233; Federal Constitution Articles 3, 11, 121(1A), 153, to confirm with a lawyer |
| CONTEMPT | Contempt of court, scandalising the court or committal. | lawyer | yes | J A | MY: Federal Constitution Art 126, Courts of Judicature Act 1964 s 13, Rules of Court 2012 O 52 and the common law (the research found no Malaysian contempt statute); AU: contempt of court at general law, including scandalising the court, to confirm with a lawyer |
| DEFAMATION_CASE | A defamation case. | warn; lawyer in the MY edition on an article when a private person is named and the report may not be contemporaneous | yes | J A | Republishing defamatory words can itself be defamatory; Defamation Act 1957 (MY) s 11 privilege for fair and accurate contemporaneous court reports, to confirm with a lawyer |
| MY_REPORT_PRIVILEGE | MY only. A private person is named in a report that may not be contemporaneous, or that is of a hearing in chambers. | lawyer | yes | A | Defamation Act 1957 (MY) s 11 (privilege for fair and accurate reports of proceedings publicly heard, published contemporaneously), to confirm with a lawyer |
| GUILT_WORDS | Words of guilt ("guilty", "fraudster", "scammer", "penipu" and others) in a draft when nothing has been decided, or the record has no finding. | warn | no | A S | Defamation: an imputation of guilt before a finding is not protected by the court-report privilege, to confirm with a lawyer |
| AI_DRAFT | The engine drafted this article with AI. | warn | no | A | Editorial accuracy: an AI draft can misstate a judgment, which risks defamation and contempt, to confirm with a lawyer |
| NO_JUDGMENT_GATE | A court update with no linked judgment, so the case rules have not read the judgment. It does not fire on articles first published before the gate was applied. | lawyer | yes | A | The gate's case rules read the judgment; a court update never checked against it has not passed them, to confirm with a lawyer |
| IMAGE_IDENTITY | An image on a story that involves a child, a family matter, a sexual offence, a protected person or a private person. | lawyer | no | A | An image can identify a person whom the law protects, to confirm with a lawyer |

Each rule gives at most 10 findings on one item. Each finding names the words that tripped it, and the rules page in the workspace shows the full basis with the instrument and provision for each rule.

The drafting prompt carries the instruction of each rule that found something (for example, "Name no party, child or relative; no suburb, school or employer."), and any instruction a lawyer added at release. The AI is told, not trusted: the gate runs again on what it writes.

## What the gate cannot do

Software cannot see these. A person must.

- **Orders it has not been told about.** An order made orally in court, made after the judgment was published, or made in another case about the same people. The register only holds what people enter. Malaysia has no public register of gag orders that the research could find.
- **Appeals filed later.** APPEAL_PENDING sees only what the judgment says. A later appeal is linked to an article only when the appeal judgment itself comes through the engine and names the earlier citation or file number.
- **Age.** It cannot tell that a party or witness is a child unless the text says so.
- **Jigsaw identification.** Details that are harmless alone (a suburb, an employer, a job, a date) can identify someone together. The gate checks names and personal details, not combinations.
- **Fairness and accuracy.** Whether a summary is a fair and accurate account of the judgment. Whether the headline overstates it.
- **Open court or chambers.** Whether a hearing was held in open court, which matters to privilege in Malaysia. MY_REPORT_PRIVILEGE raises the question but cannot answer it.
- **Charges elsewhere.** Whether a party in a civil case faces criminal charges in another court.
- **Who counts as news media.** Whether this publication meets the tests for the journalism exemptions in privacy law.
- **Pictures.** What an image shows. IMAGE_IDENTITY only notes that an image sits on a sensitive story.
- **PDFs and scans.** The engine keeps only text pages from feeds. A PDF or scanned judgment is held by NO_TEXT until a person pastes its text.
- **Other spellings and languages.** It reads English and a list of Bahasa Malaysia words. A name spelt differently in the draft, or wording in another language, can get past it.
- **Australian notes published elsewhere.** See below.

## The Australian daily note has not passed this gate

The Lawgistics Australia site publishes a daily court note written by its own scheduled task, with no human review before it goes live. **Those notes have not passed this gate.** They will not have passed it until that task calls `scripts/gate.js` before it pushes, and stops when the gate says so. This build does not change the Australian site or its task.

`scripts/gate.js` is ready for that:

```bash
echo '{"edition":"AU","meta":{"citation":"[2026] FCA 1","case_name":"...","court":"Federal Court of Australia","court_code":"FCA","decision_date":"2026-12-01"},"text":"<the judgment>","draft":{"title":"...","dek":"...","what_happened":"..."}}' | node scripts/gate.js
```

- Input, as JSON on stdin: `edition` (MY or AU, required), `meta`, `text` (the judgment), `draft` (the article fields), and optionally `restrictions`, `now`, `known_bodies`, `gate_applied_at` and `source`. Without `source` the SOURCE rule is not run, because the caller chose the source.
- Output, as JSON on stdout: `worst`, `rules_hash` and `findings`, each finding with its `stage`.
- Exit code: 2 when any finding is block, lawyer or redact; 0 otherwise; 1 on bad input.

## What a lawyer must confirm

No statute was read from an official site while the gate was built. The research came from search extracts, so every basis says "to confirm with a lawyer". The detection does not depend on the citation being right, but the basis shown in the workspace does. Ask a lawyer to confirm these first.

**Malaysia**
- Child Act 2001 s 15: its scope for media, the court's power to dispense with it, and the penalty.
- Courts of Judicature Act 1964 s 15(2) and Subordinate Courts Act 1948 s 101: orders protecting witnesses, and how a publisher learns of them.
- Contempt: the research found no Malaysian contempt statute. Confirm the position under Art 126, s 13 and the common law.
- Adult complainants in sexual offence cases: no statutory bar on identifying them was found. The gate holds them as house policy.
- Defamation Act 1957 s 11: whether a report published later than the hearing, or of a hearing in chambers, keeps the privilege.
- Personal Data Protection Act 2010 s 45(2)(f): whether this publication meets the journalism exemption.
- Anti-Trafficking in Persons and Anti-Smuggling of Migrants Act 2007 s 58.
- Law Reform (Marriage and Divorce) Act 1976 and the Islamic family law enactments of the 14 states and territories: no express publication bar was found.
- Sedition, the Penal Code and the Communications and Multimedia Act on race, religion and royalty.
- The case number codes that mark criminal, family and children's matters.

**Australia**
- Family Law Act 1975 s 114Q (which replaced s 121), and that general federal law matters in the Federal Circuit and Family Court (Division 2) are not family matters.
- The court codes the gate treats as children's courts.
- Sexual offence complainants in South Australia, Tasmania, the ACT and the Northern Territory: not yet in the rules.
- Queensland: the Criminal Law (Sexual Offences) Act 1978 was repealed on 26 May 2025; confirm Evidence Act 1977 s 103ZZN replaces it.
- The penalties, none of which were confirmed: Federal Court of Australia Act s 37AL, Crimes Act 1914 s 15YR, Crimes Act 1900 (NSW) s 578A, Children, Youth and Families Act 2005 (Vic) s 534, Open Courts Act 2013 (Vic) s 23, Evidence Act 1906 (WA) s 36C, Domestic and Family Violence Protection Act 2012 (Qld) s 159, Guardianship Act 1987 (NSW) s 101, Mental Health Act 2007 (NSW) s 162, Civil and Administrative Tribunal Act 2013 (NSW) s 65.
- Not confirmed at all: the section of the Adoption Act 2000 (NSW), Family Violence Protection Act 2008 (Vic) s 166, Children and Community Services Act 2004 (WA) s 237, Family Court Act 1997 (WA) s 243.
- Privacy Act 1988 s 7B(4) and the journalist exemption in Schedule 2, clause 15: whether this publication is covered.
- The 60-day window in FIRST_INSTANCE is a working figure, not a legal one.

## Decisions for the owner

These are open. Each one was set to hold more, not less, until you decide.

- APPEAL_PENDING is lawyer level at every court level, including a final court.
- NAME_IN_DRAFT blocks a party's name even when the name is also a common word.
- The list of Australian children's court codes and the Bahasa Malaysia word lists need a lawyer's check.
- A restriction added after a judgment's text was cut for storage is checked only against the stored text (the first part and the last 30,000 characters of a very long judgment).
- `known_bodies` (Settings, engine): names the gate should treat as organisations, not private people. It is empty by default. A change to it never closes an open block, lawyer or redact check on an article: a check the gate finds only without the setting stays open, marked "No longer detected because of the known bodies setting, not the text; a lawyer confirms", until a lawyer resolves it.

## The first application

The gate is not applied to articles that are already live until an owner says so. Before that, the bulk re-checks do nothing and the engine does not run.

1. Make sure at least one active account is marked as a lawyer (`/admin/users`).
2. Run `npm run gate:report` (with the same `DATA_DIR` as the server), or open the panel on `/admin/engine`. It lists what the gate would raise on every article, which live articles would come down, and which live court updates were never checked against a judgment. It changes nothing.
3. Read the list with the lawyer. Fix or take down what needs it.
4. An owner presses "Apply the legal gate to existing articles" on `/admin/engine` and ticks to confirm. From then on the bulk re-checks run, and the engine can be switched on.

Court updates published before that moment are not held for having no linked judgment. They are listed on `/admin/engine` as "Live court updates never checked against the judgment", each with a way to paste the judgment and run the gate on it.
