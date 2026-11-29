import type { Metadata } from "next";
import Link from "next/link";
import { NewEnquiryForm } from "@/components/admin/new-enquiry-form";
import ui from "@/components/admin/ui.module.css";
import { requireSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Add enquiry" };

export default async function NewEnquiryPage() {
  await requireSession();

  return (
    <div className={`wrap ${ui.page}`}>
      <p>
        <Link href="/admin" className={ui.back}>
          Pipeline
        </Link>
      </p>
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Add enquiry</h1>
          <p className={`${ui.muted} ${ui.measure}`}>
            For an enquiry that reached you by referral, at an event or through an existing relationship. Enquiries sent through the website
            form arrive here on their own.
          </p>
        </div>
      </div>
      <div className={`${ui.block} ${ui.stack}`}>
        <p className={`notice ${ui.measure}`}>
          An enquiry added by hand has no website consent recorded against it, and its page says so.
        </p>
        <NewEnquiryForm />
      </div>
    </div>
  );
}
