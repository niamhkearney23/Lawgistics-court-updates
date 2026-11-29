import type { Metadata } from "next";
import { Section } from "@/components/admin/parts";
import ui from "@/components/admin/ui.module.css";
import { launchItems, type LaunchItem } from "@/content/launch";
import { requireSession } from "@/lib/auth/session";
import { adminUsersProblem } from "@/lib/auth/users";
import { isDatabaseConfigured } from "@/lib/db";
import { sessionSecret } from "@/lib/secrets";
import styles from "./launch.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Launch checklist" };

const tally = (items: readonly LaunchItem[]) => `${items.filter((item) => item.done).length} of ${items.length} done`;

function Items({ items, labelledBy }: { items: readonly LaunchItem[]; labelledBy: string }) {
  return (
    <ul className={styles.items} aria-labelledby={labelledBy}>
      {items.map((item) => (
        <li key={item.id} className={item.done ? styles.done : undefined}>
          <span>
            <span className={`status ${item.done ? ui.tagDone : ui.tagOpen}`}>{item.done ? "Done" : "Open"}</span>
          </span>
          <div>
            <h3 className={styles.itemTitle}>{item.title}</h3>
            <p className={styles.itemDetail}>{item.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Whether something is set. The value of an environment variable is never read into the page. */
function Check({ term, ok, yes, no }: { term: string; ok: boolean; yes: string; no: string }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>
        <span className={`status ${ok ? ui.tagDone : ui.tagOpen}`}>{ok ? yes : no}</span>
      </dd>
    </div>
  );
}

export default async function LaunchPage() {
  await requireSession();

  const items = launchItems();
  const blocking = items.filter((item) => item.blocking);
  const worthDoing = items.filter((item) => !item.blocking);

  // Computed for this request, on this deployment. Only whether each is set, never what it is set to.
  const databaseConfigured = isDatabaseConfigured();
  const signInConfigured = adminUsersProblem() === null;
  const sessionSecretSet = sessionSecret() !== null;
  const siteUrlSet = Boolean(process.env.SITE_URL?.trim());
  const webhookSet = Boolean(process.env.ENQUIRY_WEBHOOK_URL?.trim());

  return (
    <div className={`wrap ${ui.page}`}>
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Launch checklist</h1>
          <p className={styles.tally}>{tally(items)}</p>
          <p className={`${ui.muted} ${ui.measure}`}>
            Everything that has to be supplied, decided or confirmed before the public site goes live. An item is done when the fact exists in
            the content files, or when someone has confirmed it in src/content/launch.ts and deployed. It cannot be ticked from this page.
          </p>
        </div>
      </div>

      <Section
        id="blocking"
        title="Before the site goes live"
        layout="spread"
        intro={
          <>
            <p className={ui.strong}>{tally(blocking)}</p>
            <p>The site should not be published while any of these is open.</p>
          </>
        }
      >
        <Items items={blocking} labelledBy="blocking-title" />
      </Section>

      <Section
        id="worth"
        title="Worth doing"
        layout="spread"
        intro={
          <>
            <p className={ui.strong}>{tally(worthDoing)}</p>
            <p>These do not hold up the launch.</p>
          </>
        }
      >
        <Items items={worthDoing} labelledBy="worth-title" />
      </Section>

      <Section
        id="deployment"
        title="This deployment"
        layout="spread"
        intro={<p>Checked just now, on the server answering this page. It shows whether each setting is present, never its value.</p>}
      >
        <dl className={ui.facts}>
          <Check term="Database" ok={databaseConfigured} yes="Configured" no="Not configured" />
          <Check term="Sign-in" ok={signInConfigured} yes="Configured" no="Not configured" />
          <Check term="Session secret" ok={sessionSecretSet} yes="Set" no="Not set" />
          <Check term="SITE_URL" ok={siteUrlSet} yes="Set" no="Not set" />
          <Check term="New-enquiry webhook" ok={webhookSet} yes="Set" no="Not connected" />
        </dl>
      </Section>
    </div>
  );
}
