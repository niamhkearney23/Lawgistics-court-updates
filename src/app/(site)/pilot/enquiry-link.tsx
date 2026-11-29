import Link from "next/link";
import { primaryAction } from "@/content/site";

/**
 * The one enquiry action. Every button on this page is this component, so every one carries
 * data-cta="enquiry" and leads to the enquiry form.
 */
export function EnquiryLink({ className = "", large = false, live = false }: { className?: string; large?: boolean; live?: boolean }) {
  const classes = ["lg-btn", live ? "lg-btn--live" : "", large ? "lg-btn--large" : "", className].filter(Boolean).join(" ");
  return (
    <Link href={primaryAction.href} data-cta="enquiry" className={classes}>
      {primaryAction.label}
    </Link>
  );
}
