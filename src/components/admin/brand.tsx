import Link from "next/link";
import { site } from "@/content/site";
import styles from "./shell.module.css";

/** The text wordmark and the word "Pipeline", as they appear in the dark bar. */
export function AdminBrand({ href }: { href: string }) {
  return (
    <Link href={href} className={styles.brand} aria-label={`${site.name} pipeline`}>
      <span className={styles.wordmark}>
        {site.name}
        <span className={styles.dot} aria-hidden="true" />
      </span>
      <span className={styles.descriptor}>Pipeline</span>
    </Link>
  );
}
