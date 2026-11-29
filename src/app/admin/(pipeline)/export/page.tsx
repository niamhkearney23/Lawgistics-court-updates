import type { Metadata } from "next";
import { Section } from "@/components/admin/parts";
import ui from "@/components/admin/ui.module.css";
import { ENQUIRY_EXPORT_HEADER, REVENUE_EXPORT_HEADER, exportFileName } from "@/lib/admin-export";
import { requireSession } from "@/lib/auth/session";
import { todayInMalaysia } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Export" };

export default async function ExportPage() {
  await requireSession();
  const today = todayInMalaysia();

  return (
    <div className={`wrap ${ui.page}`}>
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Export</h1>
          <p className={`${ui.muted} ${ui.measure}`}>
            Two spreadsheet files (CSV) of what the pipeline holds at the moment you download them. They open in Excel, Numbers and Google
            Sheets.
          </p>
        </div>
      </div>

      <p className={`notice notice--warn ${ui.measure} ${ui.pageNotice}`}>
        Both files contain personal data, so store and share them as carefully as the enquiries themselves and delete copies you no longer
        need.
      </p>

      <Section
        id="enquiries"
        title="Enquiries"
        layout="spread"
        intro={<p>One row for each enquiry, with what the person told us, where it stands and its money columns.</p>}
      >
        <p className={ui.measure}>
          Proposed fees and confirmed revenue are in separate columns, and each heading says which it is. A proposed fee is not revenue: do not
          add the two together.
        </p>
        <p>
          {/* A plain link with the download attribute: the browser saves the file and this page stays put. */}
          <a href="/admin/export/enquiries" download={exportFileName("enquiries", today)} className="button">
            Download enquiries (CSV)
          </a>
        </p>
        <details className={ui.disclosure}>
          <summary>
            <span>Columns in this file</span>
          </summary>
          <ul className={`list ${ui.disclosureBody}`}>
            {ENQUIRY_EXPORT_HEADER.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </details>
      </Section>

      <Section
        id="revenue"
        title="Confirmed revenue"
        layout="spread"
        intro={<p>One row for each entry of money recorded as received, with the enquiry it belongs to.</p>}
      >
        <p className={ui.measure}>
          Voided entries are included and marked &ldquo;yes&rdquo; in the Voided column, with who voided them and why. Leave them out of any
          total.
        </p>
        <p>
          <a href="/admin/export/revenue" download={exportFileName("revenue", today)} className="button">
            Download confirmed revenue (CSV)
          </a>
        </p>
        <details className={ui.disclosure}>
          <summary>
            <span>Columns in this file</span>
          </summary>
          <ul className={`list ${ui.disclosureBody}`}>
            {REVENUE_EXPORT_HEADER.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </details>
      </Section>
    </div>
  );
}
