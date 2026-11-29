import Link from "next/link";
import ui from "@/components/admin/ui.module.css";
import { requireSession } from "@/lib/auth/session";

/** Shown when an enquiry's address does not match anything: a mistyped link, or an enquiry since deleted. */
export default async function PipelineNotFound() {
  await requireSession();

  return (
    <div className={`wrap ${ui.page} ${ui.stack}`}>
      <h1 className={ui.title}>Nothing at this address</h1>
      <p className={ui.measure}>
        There is no enquiry or page here. The link may be mistyped, or the enquiry may have been deleted since the link was made.
      </p>
      <p>
        <Link href="/admin" className="button">
          Back to the pipeline
        </Link>
      </p>
    </div>
  );
}
