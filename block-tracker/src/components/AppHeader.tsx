import Link from "next/link";
import { signOut } from "@/app/actions";
import type { Profile } from "@/lib/auth";

export type NavKey = "week" | "plan" | "checkin" | "overview" | "settings" | "users" | "account";

export function AppHeader({ profile, current, wide = false }: { profile: Profile; current: NavKey; wide?: boolean }) {
  const links: { key: NavKey; href: string; label: string }[] =
    profile.role === "admin"
      ? [
          { key: "overview", href: "/admin", label: "Overview" },
          { key: "settings", href: "/admin/settings", label: "Settings" },
          { key: "users", href: "/admin/users", label: "Accounts" },
          { key: "account", href: "/account", label: "Password" },
        ]
      : [
          { key: "week", href: "/week", label: "My week" },
          { key: "plan", href: "/plan", label: "Plan" },
          { key: "checkin", href: "/check-in", label: "Check-in" },
          { key: "account", href: "/account", label: "Password" },
        ];

  return (
    <header className="header">
      <div className={wide ? "header__inner header__inner--wide" : "header__inner"}>
        <Link href="/" className="header__brand">
          Block Tracker
        </Link>
        <nav className="nav" aria-label="Main">
          {links.map((l) => (
            <Link key={l.key} href={l.href} aria-current={l.key === current ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="header__user">
          <span>{profile.display_name}</span>
          <form action={signOut}>
            <button type="submit" className="button button--quiet button--small">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
