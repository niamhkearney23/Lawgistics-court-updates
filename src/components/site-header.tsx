import Link from "next/link";
import { navigation, primaryAction, site } from "@/content/site";
import { NavLinks } from "@/components/nav-links";
import { MobileMenu } from "@/components/mobile-menu";
import styles from "./site-header.module.css";

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={`wrap ${styles.bar}`}>
        <Link href="/" className={styles.brand} aria-label={`${site.name} ${site.descriptor.toLowerCase()}, home`}>
          <span className={styles.wordmark}>
            {site.name}
            <span className={styles.dot} aria-hidden="true" />
          </span>
          <span className={styles.descriptor}>{site.descriptor}</span>
        </Link>

        <nav aria-label="Main" className={styles.nav}>
          <NavLinks items={navigation} className={styles.links} />
        </nav>

        <Link href={primaryAction.href} className={`button button--small ${styles.action}`}>
          {primaryAction.label}
        </Link>

        <MobileMenu items={navigation} action={primaryAction} />
      </div>
    </header>
  );
}
