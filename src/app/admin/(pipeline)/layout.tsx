import { signOut } from "@/app/admin/actions";
import { AdminNav } from "@/components/admin/admin-nav";
import { AdminBrand } from "@/components/admin/brand";
import styles from "@/components/admin/shell.module.css";
import { requireSession } from "@/lib/auth/session";

/**
 * The frame around every signed-in page. It checks the session for its own sake (it shows the person's
 * name); every page inside it checks again, because a layout is not re-run on each navigation.
 */
export default async function PipelineLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await requireSession();

  const account = (
    <>
      <span className={styles.who}>
        <span className="visually-hidden">Signed in as </span>
        {session.name}
      </span>
      <form action={signOut}>
        <button type="submit" className={styles.signOut}>
          Sign out
        </button>
      </form>
    </>
  );

  return (
    <div className={styles.shell}>
      <a className="skip-link" href="#main">
        Skip to the main content
      </a>
      <header className={`on-dark no-print ${styles.bar}`}>
        <div className={`wrap ${styles.barInner}`}>
          <AdminBrand href="/admin" />
          <AdminNav account={account} />
        </div>
      </header>
      <main id="main" tabIndex={-1} className={styles.main}>
        {children}
      </main>
    </div>
  );
}
