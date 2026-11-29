import type { Metadata } from "next";
import Link from "next/link";
import { FilterForm } from "@/components/admin/filter-form";
import { Nothing, Section, StageTag } from "@/components/admin/parts";
import ui from "@/components/admin/ui.module.css";
import { privacy } from "@/content/privacy";
import { filterEnquiries, firstParam, parseSearch, parseStageFilter, pastRetention, urgencyText } from "@/lib/admin-pipeline";
import { requireSession } from "@/lib/auth/session";
import { listEnquiries, type Enquiry } from "@/lib/enquiries";
import { formatCalendarDay, formatDay, todayInMalaysia } from "@/lib/format";
import { formatRinggit } from "@/lib/money";
import { STAGES, stageLabel, teamSizeLabel, timingLabel } from "@/lib/pipeline";
import { actionUrgency, byUrgency, summarise } from "@/lib/summary";
import styles from "./pipeline.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Pipeline" };

const enquiryHref = (enquiry: Enquiry) => `/admin/enquiries/${enquiry.id}`;
const count = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;

function ReferenceLink({ enquiry }: { enquiry: Enquiry }) {
  return (
    <Link href={enquiryHref(enquiry)} className={ui.rowLink}>
      {enquiry.reference}
      <span className="visually-hidden">, {enquiry.firmName}</span>
    </Link>
  );
}

function FirmAndPerson({ enquiry }: { enquiry: Enquiry }) {
  return (
    <>
      <span className={ui.strong}>{enquiry.firmName}</span>
      <span className={styles.person}>{enquiry.name}</span>
    </>
  );
}

/** What is due, when, and how pressing it is. The urgency is always written out, never only coloured. */
function NextAction({ enquiry, today, showAction = true }: { enquiry: Enquiry; today: string; showAction?: boolean }) {
  const urgency = actionUrgency(enquiry, today);
  const label = urgencyText(enquiry, today);
  const action = showAction ? enquiry.nextAction : "";
  if (!action && !enquiry.nextActionOn && !label) return <Nothing label="Nothing planned" />;
  return (
    <span className={styles.next}>
      {action ? <span>{action}</span> : null}
      {enquiry.nextActionOn ? <span className={styles.when}>{formatCalendarDay(enquiry.nextActionOn)}</span> : null}
      {label ? <span className={`${styles.urgency}${urgency === "overdue" ? ` ${styles.overdue}` : ""}`}>{label}</span> : null}
    </span>
  );
}

export default async function PipelinePage(props: PageProps<"/admin">) {
  await requireSession();
  const params = await props.searchParams;
  const stageFilter = parseStageFilter(params.stage);
  const search = parseSearch(params.q);
  const deleted = firstParam(params.deleted) === "1";

  const today = todayInMalaysia();
  const enquiries = await listEnquiries();
  const summary = summarise(enquiries, today);
  const urgencyOrder = byUrgency<Enquiry>(today);

  const attention = enquiries
    .filter((enquiry) => {
      const urgency = actionUrgency(enquiry, today);
      return urgency === "overdue" || urgency === "today" || urgency === "none";
    })
    .sort(urgencyOrder);

  const overRetention = pastRetention(enquiries, today, privacy.retentionMonths);

  const filtering = stageFilter !== null || search !== "";
  const shown = filterEnquiries(enquiries, { stage: stageFilter, search });
  const groups = STAGES.filter((stage) => stageFilter === null || stage.id === stageFilter)
    .map((stage) => ({ stage, rows: shown.filter((enquiry) => enquiry.stage === stage.id).sort(urgencyOrder) }))
    // A search lists only the stages it found something in; a stage filter always shows its one stage.
    .filter((group) => search === "" || group.rows.length > 0 || stageFilter !== null);

  return (
    <div className={`wrap ${ui.page}`}>
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Pipeline</h1>
          <p className={ui.muted}>
            {count(summary.total, "enquiry", "enquiries")} in all. Today is {formatCalendarDay(today)} in Malaysia.
          </p>
        </div>
        <Link href="/admin/enquiries/new" className="button">
          Add enquiry
        </Link>
      </div>

      {deleted ? (
        <p className={`notice notice--ok ${ui.pageNotice}`} role="status">
          Enquiry deleted.
        </p>
      ) : null}

      {enquiries.length === 0 ? (
        <div className={ui.empty}>
          <h2 className={ui.heading}>No enquiries yet</h2>
          <p className={ui.measure}>
            Nothing has arrived through the website form and nothing has been added by hand. When an enquiry comes in, it appears here as a
            new enquiry.
          </p>
          <p className={styles.emptyActions}>
            <Link href="/admin/enquiries/new" className="button">
              Add enquiry
            </Link>
            <Link href="/discuss" className={ui.tapLink}>
              Open the public form
            </Link>
          </p>
        </div>
      ) : (
        <>
          <Section
            id="measures"
            title="Measures"
            intro={
              <p>
                Counts are of enquiries that reached each point, whatever happened afterwards. Proposed values are not revenue. The three money
                figures are kept apart and are never added together.
              </p>
            }
          >
            <div className={styles.measures}>
              <div>
                <h3 className={`${ui.minor} ${styles.figuresTitle}`} id="measures-counts">
                  How far enquiries have got
                </h3>
                <dl className={styles.figures} aria-labelledby="measures-counts">
                  <div>
                    <dt>Discovery conversations</dt>
                    <dd>{summary.discoveryConversations}</dd>
                  </div>
                  <div>
                    <dt>Proposals sent</dt>
                    <dd>{summary.proposalsSent}</dd>
                  </div>
                  <div>
                    <dt>Pilots agreed</dt>
                    <dd>{summary.pilotsAgreed}</dd>
                  </div>
                  <div>
                    <dt>Paid pilots</dt>
                    <dd>{summary.paidPilots}</dd>
                  </div>
                </dl>
              </div>
              <div>
                <h3 className={`${ui.minor} ${styles.figuresTitle}`} id="measures-money">
                  Money, in three separate figures
                </h3>
                <dl className={styles.figures} aria-labelledby="measures-money">
                  <div>
                    <dt>
                      Open proposals (not revenue)
                      <span className={styles.figureNote}>
                        Fees in {count(summary.openProposalCount, "proposal", "proposals")} still awaiting an answer
                      </span>
                    </dt>
                    <dd>{formatRinggit(summary.openProposalFeeSen)}</dd>
                  </div>
                  <div>
                    <dt>
                      Agreed fees (not yet all received)
                      <span className={styles.figureNote}>Proposed fees where the pilot is agreed, active or completed</span>
                    </dt>
                    <dd>{formatRinggit(summary.agreedFeeSen)}</dd>
                  </div>
                  <div>
                    <dt>
                      Confirmed revenue received
                      <span className={styles.figureNote}>Entries recorded as received, voided entries left out</span>
                    </dt>
                    <dd>{formatRinggit(summary.confirmedRevenueSen)}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </Section>

          <Section
            id="attention"
            title="Needs attention"
            intro={
              <p>
                {count(summary.overdueActions, "enquiry is", "enquiries are")} overdue, {summary.dueTodayActions} due today and{" "}
                {summary.noNextAction} with no next action planned. Completed and closed enquiries are left out.
              </p>
            }
          >
            {attention.length === 0 ? (
              <p className={ui.muted}>Nothing is overdue or due today, and every open enquiry has a next action planned.</p>
            ) : (
              <table className={ui.table} role="table" aria-labelledby="attention-title">
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">
                      Reference
                    </th>
                    <th role="columnheader" scope="col">
                      Firm and person
                    </th>
                    <th role="columnheader" scope="col">
                      Stage
                    </th>
                    <th role="columnheader" scope="col">
                      Next action
                    </th>
                    <th role="columnheader" scope="col">
                      When
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {attention.map((enquiry) => (
                    <tr key={enquiry.id} role="row">
                      <td role="cell" className={ui.cellLead}>
                        <ReferenceLink enquiry={enquiry} />
                      </td>
                      <td role="cell" className={ui.cellLead}>
                        <FirmAndPerson enquiry={enquiry} />
                      </td>
                      <td role="cell" data-label="Stage">
                        <span>
                          <StageTag stage={enquiry.stage} />
                        </span>
                      </td>
                      <td role="cell" data-label="Next action">
                        {enquiry.nextAction ? <span>{enquiry.nextAction}</span> : <Nothing label="Not described" />}
                      </td>
                      <td role="cell" data-label="When">
                        <NextAction enquiry={enquiry} today={today} showAction={false} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          {overRetention.length > 0 ? (
            <section aria-labelledby="retention-title" className={`notice notice--warn ${ui.noticeBlock} ${ui.pageNotice}`}>
              <h2 id="retention-title" className={ui.minor}>
                Past the retention period: {count(overRetention.length, "enquiry", "enquiries")}
              </h2>
              <p className={ui.measure}>
                The privacy notice promises that an enquiry which does not lead to an engagement is deleted within {privacy.retentionMonths}{" "}
                months. These are new or closed, and were created longer ago than that. Open each one and delete it, or move it on if it is
                still live.
              </p>
              <ul className={styles.retention}>
                {overRetention.map((enquiry) => (
                  <li key={enquiry.id}>
                    <Link href={enquiryHref(enquiry)}>{enquiry.reference}</Link>
                    <span>
                      {enquiry.firmName}, {stageLabel(enquiry.stage)}, created {formatDay(enquiry.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <Section id="all" title="All enquiries" intro={<p>Grouped by stage. Within a stage, the most pressing next action comes first.</p>}>
            <FilterForm
              search={search}
              stage={stageFilter ?? ""}
              stages={STAGES.map((stage) => ({ id: stage.id, label: `${stage.label} (${summary.byStage[stage.id]})` }))}
              className={styles.filter}
            />

            {/* Always in the page, so a screen reader hears the result when a filter is applied. */}
            <div role="status" className={styles.filterStatus}>
              {filtering ? (
                <p className={styles.filterState}>
                  <span>
                    Showing {shown.length} of {count(enquiries.length, "enquiry", "enquiries")}.
                    {stageFilter !== null ? ` Stage: ${stageLabel(stageFilter)}.` : ""}
                    {search !== "" ? ` Search: “${search}”.` : ""}
                  </span>
                  <Link href="/admin#all">Clear the filter</Link>
                </p>
              ) : null}
            </div>

            {filtering && shown.length === 0 && stageFilter === null ? (
              <p className={ui.muted}>No enquiry matches that search.</p>
            ) : (
              <table className={ui.table} role="table" aria-labelledby="all-title">
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">
                      Reference
                    </th>
                    <th role="columnheader" scope="col" className={ui.colWide}>
                      Firm and person
                    </th>
                    <th role="columnheader" scope="col">
                      Team size
                    </th>
                    <th role="columnheader" scope="col">
                      Timing
                    </th>
                    <th role="columnheader" scope="col">
                      Next action
                    </th>
                    <th role="columnheader" scope="col" className={ui.num}>
                      Proposed pilot fee
                    </th>
                    <th role="columnheader" scope="col" className={ui.num}>
                      Confirmed revenue
                    </th>
                    <th role="columnheader" scope="col">
                      Last updated
                    </th>
                  </tr>
                </thead>
                {groups.map(({ stage, rows }) => (
                  <tbody key={stage.id} role="rowgroup">
                    <tr role="row" className={ui.groupRow}>
                      <th role="rowheader" scope="rowgroup" colSpan={8}>
                        <span>{stage.label}</span>{" "}
                        <span className={ui.groupCount}>
                          {rows.length}
                          {filtering && rows.length !== summary.byStage[stage.id] ? ` of ${summary.byStage[stage.id]}` : ""}
                          <span className="visually-hidden"> {rows.length === 1 && !filtering ? "enquiry" : "enquiries"}</span>
                        </span>
                      </th>
                    </tr>
                    {rows.length === 0 ? (
                      <tr role="row">
                        <td role="cell" colSpan={8} className={`${ui.cellWhole} ${ui.muted}`}>
                          None
                        </td>
                      </tr>
                    ) : (
                      rows.map((enquiry) => (
                        <tr key={enquiry.id} role="row">
                          <td role="cell" className={ui.cellLead}>
                            <ReferenceLink enquiry={enquiry} />
                          </td>
                          <td role="cell" className={ui.cellLead}>
                            <FirmAndPerson enquiry={enquiry} />
                          </td>
                          <td role="cell" data-label="Team size">
                            <span>{teamSizeLabel(enquiry.teamSize)}</span>
                          </td>
                          <td role="cell" data-label="Timing">
                            <span>{timingLabel(enquiry.timing)}</span>
                          </td>
                          <td role="cell" data-label="Next action">
                            <NextAction enquiry={enquiry} today={today} />
                          </td>
                          <td role="cell" data-label="Proposed pilot fee" className={ui.num}>
                            <span>{enquiry.proposalFeeSen === null ? <Nothing label="None proposed" /> : formatRinggit(enquiry.proposalFeeSen)}</span>
                          </td>
                          <td role="cell" data-label="Confirmed revenue" className={ui.num}>
                            <span>
                              {enquiry.confirmedRevenueSen > 0 ? formatRinggit(enquiry.confirmedRevenueSen) : <Nothing label="None received" />}
                            </span>
                          </td>
                          <td role="cell" data-label="Last updated">
                            <span className={ui.nowrap}>{formatDay(enquiry.updatedAt)}</span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                ))}
              </table>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
