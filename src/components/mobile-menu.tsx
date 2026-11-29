"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import styles from "./site-header.module.css";

/**
 * The small-screen menu. It is a native <details>, so it opens from the keyboard and without JavaScript;
 * the script only closes it again after a link is followed or Escape is pressed.
 */
export function MobileMenu({
  items,
  action,
}: {
  items: readonly { href: string; label: string }[];
  action: { href: string; label: string };
}) {
  const pathname = usePathname();
  const details = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (details.current) details.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const element = details.current;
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

  return (
    <details ref={details} className={styles.menu}>
      <summary className={styles.menuToggle}>Menu</summary>
      <nav aria-label="Main, small screens" className={styles.menuPanel}>
        <ul>
          {items.map((item) => (
            <li key={item.href}>
              <Link href={item.href} aria-current={pathname === item.href ? "page" : undefined}>
                {item.label}
              </Link>
            </li>
          ))}
          <li>
            <Link href={action.href} className="lg-btn lg-btn--live" data-cta="enquiry">
              {action.label}
            </Link>
          </li>
        </ul>
      </nav>
    </details>
  );
}
