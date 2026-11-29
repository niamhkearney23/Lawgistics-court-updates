import Link from "next/link";
import { navigation, primaryAction, site } from "@/content/site";
import { HeaderEnquiry } from "@/components/header-enquiry";
import { MobileMenu } from "@/components/mobile-menu";
import { NavLinks } from "@/components/nav-links";
import styles from "./site-header.module.css";

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={`lg-wrap ${styles.bar}`}>
        <Link href="/" className={styles.wordmark} aria-label={`${site.name}, home`}>
          {site.name}
        </Link>

        <nav aria-label="Main" className={styles.nav}>
          <NavLinks items={navigation} className={styles.links} />
        </nav>

        <Link href={primaryAction.href} className={`lg-btn lg-btn--line lg-btn--small ${styles.action}`} data-cta="enquiry">
          {primaryAction.label}
        </Link>

        <HeaderEnquiry href={primaryAction.href} label={primaryAction.label} short={primaryAction.short} />

        <MobileMenu items={navigation} action={primaryAction} />
      </div>
    </header>
  );
}
