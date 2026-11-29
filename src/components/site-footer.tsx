import Link from "next/link";
import { navigation, primaryAction, site, standingDisclaimer } from "@/content/site";
import { Logo } from "@/components/logo";
import { Placeholder } from "@/components/placeholder";
import styles from "./site-footer.module.css";

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className={`lg-night ${styles.footer}`} data-night>
      <div className={`lg-wrap ${styles.inner}`}>
        <div className={styles.top}>
          <div className={styles.lead}>
            <p className={styles.wordmark}>
              <Logo tone="dark" className={styles.logo} />
            </p>
            <p className={styles.line}>Infrastructure for independent lawyers in Malaysia: systems, tools and training for a practice of your own.</p>
          </div>

          <nav aria-label="Footer" className={styles.col}>
            <h2 className="lg-label">This site</h2>
            <ul>
              {navigation.map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>{item.label}</Link>
                </li>
              ))}
              <li>
                <Link href={primaryAction.href} data-cta="enquiry">
                  {primaryAction.label}
                </Link>
              </li>
              <li>
                <Link href="/privacy">Privacy notice</Link>
              </li>
            </ul>
          </nav>

          <div className={styles.col}>
            <h2 className="lg-label">Contact</h2>
            <ul>
              <li>
                <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
              </li>
              {site.phone ? (
                <li>
                  <a href={`tel:${site.phone.replace(/[^\d+]/g, "")}`}>{site.phone}</a>
                </li>
              ) : null}
              <li>
                <a href={site.mainSiteUrl} rel="noopener">
                  lawgistics.my
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className={styles.base}>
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
      </div>
    </footer>
  );
}
