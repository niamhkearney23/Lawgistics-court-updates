"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

/** Collapses or expands the admin sidebar and remembers the choice in a cookie. */
export function SidebarToggle({ variant }: { variant: "collapse" | "expand" }) {
  function toggle() {
    const shell = document.querySelector<HTMLElement>(".adminshell");
    if (!shell) return;
    const next = variant === "collapse" ? "true" : "false";
    shell.dataset.collapsed = next;
    document.cookie = `lg_sidebar=${next}; path=/; max-age=31536000; samesite=lax`;
  }
  return variant === "collapse" ? (
    <button type="button" className="btn btn--ghost btn--icon btn--sm" onClick={toggle} aria-label="Collapse sidebar">
      <PanelLeftClose size={17} strokeWidth={1.75} />
    </button>
  ) : (
    <button type="button" className="sidebar__link sidebar__link--button sidebar__expand" onClick={toggle} aria-label="Expand sidebar" title="Expand sidebar">
      <PanelLeftOpen size={17} strokeWidth={1.75} />
    </button>
  );
}
