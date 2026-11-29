"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import styles from "./site-header.module.css";

/**
 * The small-screen menu. It is a native <details>, so it opens from the keyboard and without JavaScript;
 * the script only closes it again: after a link is followed (including the link to the page you are already
 * on), on Escape, when focus moves out of it, and when a touch or click lands outside it. The open panel covers
 * the top of the page, so it must never be left open behind where focus or the reader's finger has gone.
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
    // Focus moved to something outside the menu (Tab past the last link, or Shift+Tab back out of the toggle).
    // A null relatedTarget means the window lost focus or nothing took it, so the menu stays as it is.
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (element.open && next instanceof Node && !element.contains(next)) element.open = false;
    };
    const onPointerDown = (event: PointerEvent) => {
      if (element.open && event.target instanceof Node && !element.contains(event.target)) element.open = false;
    };
    element.addEventListener("keydown", onKey);
    element.addEventListener("focusout", onFocusOut);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      element.removeEventListener("keydown", onKey);
      element.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  // The route does not change when the link points at the page already open, so the effect above would not fire.
  const close = () => {
    if (details.current) details.current.open = false;
  };

  return (
    <details ref={details} className={styles.menu}>
      <summary className={styles.menuToggle}>Menu</summary>
      <nav aria-label="Main, small screens" className={styles.menuPanel}>
        <ul>
          {items.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={pathname === item.href || pathname.startsWith(`${item.href}/`) ? "page" : undefined}
                onClick={close}
              >
                {item.label}
              </Link>
            </li>
          ))}
          <li>
            <Link href={action.href} className="lg-btn lg-btn--live" data-cta="enquiry" onClick={close}>
              {action.label}
            </Link>
          </li>
        </ul>
      </nav>
    </details>
  );
}
