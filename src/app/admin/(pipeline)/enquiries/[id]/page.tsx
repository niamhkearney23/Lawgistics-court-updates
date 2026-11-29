import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { DeleteEnquiryForm } from "@/components/admin/delete-form";
import { DetailsForm } from "@/components/admin/details-form";
import { DraftBlock, type SavedDraft } from "@/components/admin/draft-block";
import { NoteForm } from "@/components/admin/note-form";
import { Nothing, Section, StageTag } from "@/components/admin/parts";
import { RecordRevenueForm, VoidRevenueForm } from "@/components/admin/revenue-forms";
import { StageForm } from "@/components/admin/stage-form";
import ui from "@/components/admin/ui.module.css";
import { furthestStageLabel } from "@/lib/admin-export";
import { mailLink, telLink } from "@/lib/admin-pipeline";
import { requireSession } from "@/lib/auth/session";
import { mailtoLink, openItems } from "@/lib/drafts";
import { getEnquiryDetail, type Draft, type EnquiryEvent, type RevenueEntry } from "@/lib/enquiries";
import { formatCalendarDay, formatDay, formatDayTime, todayInMalaysia } from "@/lib/format";
import { formatRinggit, senToPlain } from "@/lib/money";
import { STAGES, revenueKindLabel, sourceLabel, stageLabel, teamSizeLabel, timingLabel } from "@/lib/pipeline";
import styles from "./enquiry.module.css";

export const dynamic = "force-dynamic";

// One read per request, shared by the page title and the page itself.
const loadDetail = cache((id: string) => getEnquiryDetail(id));

export async function generateMetadata(props: PageProps<"/admin/enquiries/[id]">): Promise<Metadata> {
  await requireSession();
  const { id } = await props.params;
  const detail = await loadDetail(id);
  return { title: detail ? `${detail.enquiry.reference} ${detail.enquiry.firmName}` : "Enquiry not found" };
}

const EVENT_KIND: Record<EnquiryEvent["kind"], string> = {
  created: "Created",
  note: "Note",
  stage: "Stage",
  details: "Details",
  revenue: "Revenue",
  draft: "Draft",
};

function savedDraft(draft: Draft | undefined): SavedDraft | null {
  if (!draft) return null;
  return {
    subject: draft.subject,
    body: draft.body,
    savedAt: formatDayTime(draft.updatedAt),
    savedBy: draft.updatedBy,
    openItems: openItems(`${draft.subject}\n${draft.body}`),
  };
}

/** What happened, in words. Everything here is plain text: notes can quote what an enquirer wrote. */
function EventBody({ event }: { event: EnquiryEvent }) {
  if (event.kind === "stage") {
    const moved =
      event.fromStage && event.toStage
        ? `Moved from ${stageLabel(event.fromStage)} to ${stageLabel(event.toStage)}.`
        : event.toStage
          ? `Moved to ${stageLabel(event.toStage)}.`
          : "Stage changed.";
    return (
      <>
        <p className={ui.strong}>{moved}</p>
        {event.body ? <p className={ui.prewrap}>{event.body}</p> : null}
      </>
    );
  }
  if (event.kind === "details") {
    const lines = event.body.split("\n").filter((line) => line.trim() !== "");
    return (
      <ul className={ui.plainList}>
        {lines.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
    );
  }
  return <p className={ui.prewrap}>{event.body}</p>;
}

function RevenueItem({ enquiryId, entry }: { enquiryId: string; entry: RevenueEntry }) {
  const voided = entry.voidedAt !== null;
  const facts = (
    <>
      <span className={styles.entryAmount}>{formatRinggit(entry.amountSen)}</span>
      <span>received {formatCalendarDay(entry.receivedOn)}</span>
      <span>{revenueKindLabel(entry.kind)}</span>
    </>
  );
  return (
    <li className={voided ? styles.entryVoided : undefined}>
      <p className={styles.entryLine}>
        {voided ? (
          <>
            <span className={`status ${ui.tagQuiet}`}>Voided</span>
            <s className={styles.entryLine}>{facts}</s>
          </>
        ) : (
          facts
        )}
      </p>
      {entry.reference || entry.note ? (
        <p>
          {entry.reference ? <>Reference: {entry.reference}</> : null}
          {entry.reference && entry.note ? ". " : null}
          {entry.note ? <>Note: {entry.note}</> : null}
        </p>
      ) : null}
      <p className={ui.muted}>
        Recorded by {entry.createdBy} on {formatDayTime(entry.createdAt)}.
      </p>
      {voided ? (
        <p>
          Voided by {entry.voidedBy} on {formatDayTime(entry.voidedAt)}. Reason: {entry.voidReason}
        </p>
      ) : null}
      <VoidRevenueForm
        id={enquiryId}
        revenueId={entry.id}
        voided={voided}
        summary={`${formatRinggit(entry.amountSen)} received ${formatCalendarDay(entry.receivedOn)}`}
      />
    </li>
  );
}

export default async function EnquiryPage(props: PageProps<"/admin/enquiries/[id]">) {
  await requireSession();
  const { id } = await props.params;
  const detail = await loadDetail(id);
  if (!detail) notFound();

  const { enquiry, events, revenue, drafts, sameEmail } = detail;
  const today = todayInMalaysia();
  const phoneHref = enquiry.phone ? telLink(enquiry.phone) : null;
  const followUp = savedDraft(drafts.follow_up);
  const proposal = savedDraft(drafts.proposal);
  const currentStage = STAGES.find((stage) => stage.id === enquiry.stage);
  const liveEntries = revenue.filter((entry) => entry.voidedAt === null).length;
  const voidedEntries = revenue.length - liveEntries;

  return (
    <div className={`wrap ${ui.page}`}>
      <p>
        <Link href="/admin" className={ui.back}>
          Pipeline
        </Link>
      </p>

      <header className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>{enquiry.firmName}</h1>
          <dl className={styles.meta}>
            <div>
              <dt>Person</dt>
              <dd>{enquiry.name}</dd>
            </div>
            <div>
              <dt>Reference</dt>
              <dd className={styles.reference}>{enquiry.reference}</dd>
            </div>
            <div>
              <dt>Stage</dt>
              <dd>
                <StageTag stage={enquiry.stage} />
              </dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDay(enquiry.createdAt)}</dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>
                {sourceLabel(enquiry.source)}
                {enquiry.sourceDetail ? `: ${enquiry.sourceDetail}` : ""}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      {sameEmail.length > 0 ? (
        <div className={`notice ${ui.noticeBlock} ${ui.pageNotice}`}>
          <p>
            {sameEmail.length === 1 ? "There is another enquiry" : `There are ${sameEmail.length} other enquiries`} from the same email address:
          </p>
          <ul className={ui.tapList}>
            {sameEmail.map((other) => (
              <li key={other.id}>
                <Link href={`/admin/enquiries/${other.id}`} className={ui.tapLink}>
                  {other.reference}
                </Link>
                <span>created {formatDay(other.createdAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <nav aria-label="On this page" className={styles.jump}>
        <ul>
          <li>
            <a href="#told">What they told us</a>
          </li>
          <li>
            <a href="#stage">Stage</a>
          </li>
          <li>
            <a href="#details">Working details</a>
          </li>
          <li>
            <a href="#revenue">Confirmed revenue</a>
          </li>
          <li>
            <a href="#drafts">Drafts</a>
          </li>
          <li>
            <a href="#history">Notes and history</a>
          </li>
        </ul>
      </nav>

      <Section
        id="told"
        title="What they told us"
        layout="spread"
        intro={<p>{enquiry.source === "website" ? "As sent through the website form." : "As typed in by a member of staff."} These details are not edited here.</p>}
      >
        <dl className={ui.facts}>
          <div>
            <dt>Name</dt>
            <dd>{enquiry.name}</dd>
          </div>
          <div>
            <dt>Firm</dt>
            <dd>{enquiry.firmName}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd className={styles.contact}>
              <a href={mailLink(enquiry.email)}>{enquiry.email}</a>
            </dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd className={styles.contact}>
              {enquiry.phone ? phoneHref ? <a href={phoneHref}>{enquiry.phone}</a> : enquiry.phone : <span className={ui.muted}>Not given</span>}
            </dd>
          </div>
          <div>
            <dt>Team size</dt>
            <dd>{teamSizeLabel(enquiry.teamSize)}</dd>
          </div>
          <div>
            <dt>Timing</dt>
            <dd>{timingLabel(enquiry.timing)}</dd>
          </div>
          <div>
            <dt>Current tools</dt>
            <dd>{enquiry.currentTools || <span className={ui.muted}>Not given</span>}</dd>
          </div>
          <div>
            <dt>Their message</dt>
            <dd className={ui.prewrap}>{enquiry.mainProblem}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>{sourceLabel(enquiry.source)}</dd>
          </div>
          <div>
            <dt>Source detail</dt>
            <dd>{enquiry.sourceDetail || <span className={ui.muted}>Not given</span>}</dd>
          </div>
          <div>
            <dt>Consent</dt>
            <dd>
              {enquiry.consentAt ? (
                <>
                  <p>Given on {formatDayTime(enquiry.consentAt)}, Malaysian time, by ticking the box on the website form.</p>
                  <p className={styles.consentWording}>{enquiry.consentWording || "No wording was recorded."}</p>
                  <p>Privacy notice version: {enquiry.privacyNoticeVersion || "not recorded"}</p>
                </>
              ) : (
                <p>Added by hand: no website consent recorded</p>
              )}
            </dd>
          </div>
        </dl>
      </Section>

      <Section
        id="stage"
        title="Stage"
        layout="spread"
        intro={
          <>
            <p className={styles.stageNow}>
              <span>Now:</span> <StageTag stage={enquiry.stage} />
            </p>
            {currentStage ? <p>{currentStage.hint}</p> : null}
            <p>
              In this stage since {formatDay(enquiry.stageChangedAt)}. Counted as having reached: {furthestStageLabel(enquiry.furthestRank)}.
            </p>
            {enquiry.stage === "closed" && enquiry.closedReason ? <p>Reason recorded: {enquiry.closedReason}</p> : null}
          </>
        }
      >
        <StageForm id={enquiry.id} version={enquiry.version} stage={enquiry.stage} />
        <details className={ui.disclosure}>
          <summary>
            <span>What each stage means</span>
          </summary>
          <ul className={`${ui.disclosureBody} ${styles.stageList}`}>
            {STAGES.map((stage) => (
              <li key={stage.id}>
                <b>{stage.label}.</b> {stage.hint}
              </li>
            ))}
          </ul>
        </details>
      </Section>

      <Section
        id="details"
        title="Working details"
        layout="spread"
        intro={<p>Who is looking after this, what happens next, and what has been proposed. Each save is added to the history.</p>}
      >
        <DetailsForm
          id={enquiry.id}
          version={enquiry.version}
          details={{
            segment: enquiry.segment,
            owner: enquiry.owner,
            nextAction: enquiry.nextAction,
            nextActionOn: enquiry.nextActionOn ?? "",
            proposalFee: senToPlain(enquiry.proposalFeeSen),
            proposalMonthly: senToPlain(enquiry.proposalMonthlySen),
            proposalSentOn: enquiry.proposalSentOn ?? "",
          }}
        />
      </Section>

      <Section
        id="revenue"
        title="Confirmed revenue"
        layout="spread"
        intro={
          <p>
            Money that has actually been received from this firm. A proposed fee is never counted here. An entry cannot be edited: if one is
            wrong, void it and record it again.
          </p>
        }
      >
        {revenue.length === 0 ? (
          <p className={ui.muted}>No money has been recorded as received.</p>
        ) : (
          <ul className={styles.entries} aria-label="Revenue entries">
            {revenue.map((entry) => (
              <RevenueItem key={entry.id} enquiryId={enquiry.id} entry={entry} />
            ))}
          </ul>
        )}
        <dl>
          <div className={styles.total}>
            <dt>
              Confirmed revenue received
              {voidedEntries > 0 ? <span className={ui.muted}> (voided entries left out)</span> : null}
            </dt>
            <dd>{formatRinggit(enquiry.confirmedRevenueSen)}</dd>
          </div>
        </dl>
        <p className={styles.figureRow}>
          <span>
            Proposed pilot fee, for comparison (not revenue):{" "}
            {enquiry.proposalFeeSen === null ? <Nothing label="none proposed" /> : <b>{formatRinggit(enquiry.proposalFeeSen)}</b>}
          </span>
        </p>
        <RecordRevenueForm id={enquiry.id} today={today} />
      </Section>

      <Section
        id="drafts"
        title="Drafts"
        layout="spread"
        intro={
          <>
            <p className={ui.strong}>Nothing is sent from here. Copy the text into your own email or document.</p>
            <p>Each draft starts from the template and this enquiry&rsquo;s details. Instructions in [SQUARE BRACKETS] are for you to replace.</p>
          </>
        }
      >
        <DraftBlock
          id={enquiry.id}
          kind="follow_up"
          title="Follow-up email"
          draft={followUp}
          useLink={
            followUp
              ? {
                  href: mailtoLink(enquiry.email, followUp.subject, followUp.body),
                  label: "Open in your email program",
                  note: "Uses the last saved text. A long draft may be cut short by the email program: copying is safer.",
                }
              : null
          }
        />
        <DraftBlock
          id={enquiry.id}
          kind="proposal"
          title="Proposal"
          draft={proposal}
          useLink={
            proposal
              ? {
                  href: `/admin/enquiries/${enquiry.id}/proposal`,
                  label: "Open the print view",
                  note: "Shows the last saved text, laid out for printing or saving as a PDF.",
                }
              : null
          }
        />
      </Section>

      <Section id="history" title="Notes and history" layout="spread" intro={<p>Everything that has happened to this enquiry, newest first.</p>}>
        <NoteForm id={enquiry.id} />
        <ol className={styles.timeline} aria-label="History, newest first">
          {events.map((event) => (
            <li key={event.id}>
              <div className={styles.eventMeta}>
                <span className={styles.eventKind}>{EVENT_KIND[event.kind] ?? "Entry"}</span>
                <span>
                  <time dateTime={event.createdAt}>{formatDayTime(event.createdAt)}</time>
                </span>
                <span>{event.actor}</span>
              </div>
              <div className={styles.eventBody}>
                <EventBody event={event} />
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section
        id="delete"
        title="Delete this enquiry"
        layout="spread"
        intro={<p>For a deletion request, or for spam. Closing an enquiry is done under Stage and keeps the record.</p>}
      >
        <DeleteEnquiryForm id={enquiry.id} reference={enquiry.reference} hasConfirmedRevenue={enquiry.confirmedRevenueSen > 0} />
      </Section>
    </div>
  );
}
