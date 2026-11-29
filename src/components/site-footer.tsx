import Link from "next/link";
import { navigation, primaryAction, site, standingDisclaimer } from "@/content/site";
import { Placeholder } from "@/components/placeholder";
import styles from "./site-footer.module.css";

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className={`on-dark ${styles.footer}`}>
      <div className={`wrap ${styles.grid}`}>
        <div className={styles.lead}>
          <p className={styles.wordmark}>
            {site.name}
            <span className={styles.dot} aria-hidden="true" />
          </p>
          <p className={styles.line}>Operations, tools and training for independent lawyers and small firms in Malaysia.</p>
        </div>

        <nav aria-label="Footer">
          <h2 className={styles.heading}>This site</h2>
          <ul className={styles.list}>
            {navigation.map((item) => (
              <li key={item.href}>
                <Link href={item.href}>{item.label}</Link>
              </li>
            ))}
            <li>
              <Link href={primaryAction.href}>{primaryAction.label}</Link>
            </li>
            <li>
              <Link href="/privacy">Privacy notice</Link>
            </li>
          </ul>
        </nav>

        <div>
          <h2 className={styles.heading}>Contact</h2>
          <ul className={styles.list}>
            <li>
              <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
            </li>
            {site.phone ? <li>{site.phone}</li> : null}
            <li>
              <a href={site.mainSiteUrl} rel="noopener">
                lawgistics.my
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className={`wrap ${styles.base}`}>
        <p>{standingDisclaimer}</p>
        <p>
          &copy; {year} {site.legalEntity ?? site.name}
          {site.registrationNumber ? ` (${site.registrationNumber})` : ""}
          {site.registeredAddress ? `, ${site.registeredAddress}` : ""}
        </p>
        {site.legalEntity ? null : (
          <Placeholder title="registered business details">
            The registered name, SSM number and address of the business are not set. Add them in src/content/site.ts.
          </Placeholder>
        )}
      </div>
    </footer>
  );
}
