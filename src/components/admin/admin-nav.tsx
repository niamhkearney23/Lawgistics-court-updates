"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import styles from "./shell.module.css";

const ITEMS = [
  { href: "/admin", label: "Pipeline" },
  { href: "/admin/enquiries/new", label: "Add enquiry" },
  { href: "/admin/launch", label: "Launch checklist" },
  { href: "/admin/export", label: "Export" },
] as const;

/** "page" for the page itself; "true" for a page that belongs under it (an enquiry belongs under Pipeline). */
function currentFor(pathname: string, href: string): "page" | "true" | undefined {
  if (pathname === href) return "page";
  if (href === "/admin") return pathname.startsWith("/admin/enquiries/") && pathname !== "/admin/enquiries/new" ? "true" : undefined;
  return pathname.startsWith(`${href}/`) ? "true" : undefined;
}

/**
 * The pipeline's navigation. On a wide screen the links sit in the bar. On a narrow one they are inside a
 * native <details>, which opens from the keyboard and without JavaScript; the script only closes it again
 * after a link is followed or Escape is pressed.
 */
export function AdminNav({ account }: { account: ReactNode }) {
  const pathname = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const element = menu.current;
    if (!element) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && element.open) {
        element.open = false;
        element.querySelector("summary")?.focus();
      }
    };
    element.addEventListener("keydown", onKey);
    return () => element.removeEventListener("keydown", onKey);
  }, []);

  const close = () => {
    if (menu.current) menu.current.open = false;
  };

  return (
    <>
      <nav aria-label="Pipeline" className={styles.nav}>
        <ul className={styles.links}>
          <NavItems pathname={pathname} />
        </ul>
      </nav>
      <div className={styles.account}>{account}</div>

      <details ref={menu} className={styles.menu}>
        <summary className={styles.menuToggle}>Menu</summary>
        <div className={styles.menuPanel}>
          <nav aria-label="Pipeline, small screens">
            <ul>
              <NavItems pathname={pathname} onFollow={close} />
            </ul>
          </nav>
          <div className={styles.menuAccount}>{account}</div>
        </div>
      </details>
    </>
  );
}

function NavItems({ pathname, onFollow }: { pathname: string; onFollow?: () => void }) {
  return ITEMS.map((item) => (
    <li key={item.href}>
      <Link href={item.href} aria-current={currentFor(pathname, item.href)} onClick={onFollow}>
        {item.label}
      </Link>
    </li>
  ));
}
