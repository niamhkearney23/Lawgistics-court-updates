import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/admin/print-button";
import { parseProposalText, renderProposalBlocks } from "@/components/admin/proposal-text";
import ui from "@/components/admin/ui.module.css";
import { site } from "@/content/site";
import { requireSession } from "@/lib/auth/session";
import { openItems } from "@/lib/drafts";
import { getEnquiryDetail } from "@/lib/enquiries";
import { formatDayTime } from "@/lib/format";
import styles from "./proposal.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Proposal print view" };

/**
 * The saved proposal draft laid out as a document, for printing or saving as a PDF from the browser.
 * It shows the last saved text exactly; nothing is sent, and nothing here is a finished proposal until
 * every instruction in square brackets has been replaced.
 */
export default async function ProposalPrintPage(props: PageProps<"/admin/enquiries/[id]/proposal">) {
  await requireSession();
  const { id } = await props.params;
  const detail = await getEnquiryDetail(id);
  if (!detail) notFound();

  const { enquiry } = detail;
  const draft = detail.drafts.proposal;
  const back = `/admin/enquiries/${enquiry.id}`;

  if (!draft) {
    return (
      <div className={`${styles.page} ${ui.stack}`}>
        <p>
          <Link href={`${back}#drafts`} className={ui.back}>
            Back to {enquiry.firmName}
          </Link>
        </p>
        <h1 className={ui.title}>No proposal draft yet</h1>
        <p className={ui.measure}>
          There is no saved proposal for {enquiry.firmName} ({enquiry.reference}). Create one from the template under Drafts on the enquiry
          page, edit it, and come back here to print it.
        </p>
      </div>
    );
  }

  const blocks = parseProposalText(draft.body);
  const hasMainHeading = blocks.some((block) => block.type === "h1");
  const outstanding = openItems(`${draft.subject}\n${draft.body}`);

  return (
    <div className={styles.page}>
      <div className={`no-print ${styles.toolbar}`}>
        <Link href={`${back}#drafts`} className={ui.back}>
          Back to {enquiry.firmName}
        </Link>
        <div className={styles.toolbarActions}>
          <PrintButton />
        </div>
      </div>

      <div className={`no-print ${styles.guidance}`}>
        <p className={ui.muted}>
          This is the proposal as last saved by {draft.updatedBy} on {formatDayTime(draft.updatedAt)}. To print it or save it as a PDF, use the
          button above or your browser&rsquo;s Print command. Only the sheet below is printed.
        </p>
        {outstanding.length > 0 ? (
          <div className={`notice notice--warn ${ui.noticeBlock}`} role="note">
            <p className={ui.strong}>
              {outstanding.length} {outstanding.length === 1 ? "item" : "items"} still to complete before this can be used
            </p>
            <ul className={`list ${ui.prewrap}`}>
              {outstanding.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <article className={styles.sheet}>
        <div className={styles.letterhead}>
          <span className={styles.wordmark}>
            {site.name}
            <span className={styles.dot} aria-hidden="true" />
          </span>
          <span className={styles.reference}>{enquiry.reference}</span>
        </div>
        <div className={styles.document}>
          {hasMainHeading ? null : <h1>{draft.subject || `Proposal for ${enquiry.firmName}`}</h1>}
          {renderProposalBlocks(blocks)}
        </div>
      </article>
    </div>
  );
}
