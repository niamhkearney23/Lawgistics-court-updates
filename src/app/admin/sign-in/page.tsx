import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminBrand } from "@/components/admin/brand";
import shell from "@/components/admin/shell.module.css";
import { SignInForm } from "@/components/admin/sign-in-form";
import ui from "@/components/admin/ui.module.css";
import { getSession } from "@/lib/auth/session";
import styles from "./sign-in.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage() {
  if (await getSession()) redirect("/admin");

  return (
    <div className={shell.shell}>
      <a className="skip-link" href="#main">
        Skip to the main content
      </a>
      <header className={`on-dark ${shell.bar}`}>
        <div className={`wrap ${shell.barInner}`}>
          <AdminBrand href="/admin/sign-in" />
        </div>
      </header>
      <main id="main" tabIndex={-1} className={`${shell.main} ${styles.main}`}>
        <div className="wrap">
          <div className={styles.column}>
            <h1 className={ui.title}>Sign in</h1>
            <SignInForm />
            <p className={styles.staff}>
              This area is for Lawgistics staff. <Link href="/">Back to the public site</Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
