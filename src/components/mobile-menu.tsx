"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type MouseEvent } from "react";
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

  // Close when the page changes. Not on the first run: the menu opens without JavaScript, so someone who opens it
  // just before the page has hydrated must not have it shut again by the script arriving.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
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
  // A link followed from the keyboard (a click with no pointer, detail 0) leaves focus on a link that has just been
  // hidden, which drops it to the top of the page: put it back on Menu, where the person was. A tap or a mouse click
  // is left alone.
  const close = (event: MouseEvent<HTMLAnchorElement>) => {
    const element = details.current;
    if (!element) return;
    element.open = false;
    if (event.detail === 0) element.querySelector("summary")?.focus();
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
