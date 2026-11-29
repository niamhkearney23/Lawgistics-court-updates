import type { Metadata } from "next";
import Link from "next/link";
import { ImportForm } from "@/components/matters/ImportForm";
import { PageHeading } from "@/components/ui/PageHeading";

export const metadata: Metadata = { title: "Import" };

export default function ImportPage() {
  return (
    <main className="page page--medium">
      <PageHeading
        eyebrow={
          <span className="crumbs">
            <Link href="/admin/matters">Matters</Link>
            <span aria-hidden="true">/</span>
            <span>Import</span>
          </span>
        }
        title="Import due dates"
        lede="Load the due dates out of Core Matter in one go. Matters that are not in the app yet are created; ones that are gain the new milestones. Importing the same export twice is safe."
      />
      <section className="section section--ink" aria-labelledby="columns-heading">
        <div className="section__head">
          <h2 id="columns-heading">Columns</h2>
        </div>
        <dl className="statement">
          <div className="statement__row">
            <dt>
              Required
              <small>Matched by name, in any order</small>
            </dt>
            <dd className="small">Matter no, Due date, Description</dd>
          </div>
          <div className="statement__row">
            <dt>
              Optional
              <small>A fee turns a deadline into a fee milestone</small>
            </dt>
            <dd className="small">Title, Client, Lawyer, Fee</dd>
          </div>
        </dl>
      </section>
      <section className="section" aria-labelledby="paste-heading">
        <div className="section__head">
          <h2 id="paste-heading">Paste or upload</h2>
        </div>
        <ImportForm />
      </section>
    </main>
  );
}
