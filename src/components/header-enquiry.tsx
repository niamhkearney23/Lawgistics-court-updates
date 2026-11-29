"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./site-header.module.css";

/**
 * The enquiry action kept beside Menu on a phone, so a visitor on a long page is never more than a tap from the
 * form. It carries the first word of the label on screen and the whole label to assistive technology, and it is
 * left out on the enquiry pages themselves, where the form is already the page. From 56rem the header's full-size
 * button does this job (site-header.tsx), so this one is hidden there, and it is also hidden where the bar is too
 * narrow, in rem, to hold it beside the wordmark and Menu at the reader's text size.
 */
export function HeaderEnquiry({ href, label, short }: { href: string; label: string; short: string }) {
  const pathname = usePathname();
  if (pathname === href || pathname.startsWith(`${href}/`)) return null;
  const rest = label.startsWith(short) ? label.slice(short.length) : "";
  return (
    <Link href={href} className={`lg-btn lg-btn--small ${styles.compact}`} data-cta="enquiry" aria-label={rest ? undefined : label}>
      {short}
      {rest ? <span className="lg-vh">{rest}</span> : null}
    </Link>
  );
}
