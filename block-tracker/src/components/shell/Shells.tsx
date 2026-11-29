import Link from "next/link";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { signOut } from "@/app/actions";
import type { Profile } from "@/lib/auth";
import { Avatar } from "@/components/ui/primitives";
import { Wordmark } from "@/components/ui/Wordmark";
import { BottomNav, SidebarLink, SidebarNav, type NavItem } from "./nav";
import { SidebarToggle } from "./SidebarToggle";

export function SignOutButton() {
  return (
    <form action={signOut}>
      <button type="submit" className="btn btn--quiet">
        Sign out
      </button>
    </form>
  );
}

/**
 * One shell for every Thomas Philip product: an ink sidebar from tablet width,
 * and a top bar with a tab bar on phones. The role decides the navigation.
 */
export function AppShell({
  profile,
  dueCount = 0,
  lawyers = [],
  collapsed,
  children,
}: {
  profile: Profile;
  dueCount?: number;
  lawyers?: Profile[];
  collapsed: "true" | "false" | "auto";
  children: ReactNode;
}) {
  const admin = profile.role === "admin";
  const home = admin ? "/admin" : "/week";
  const items: NavItem[] = admin
    ? [
        { key: "overview", href: "/admin", label: "Overview", match: ["^/admin/week", "^/admin$"] },
        { key: "standings", href: "/standings", label: "Standings", match: ["^/standings"] },
        { key: "matters", href: "/admin/matters", label: "Matters", match: ["^/admin/matters", "^/admin/import"] },
        { key: "settings", href: "/admin/settings", label: "Settings", match: ["^/admin/settings"] },
        { key: "users", href: "/admin/users", label: "Accounts", match: ["^/admin/users"] },
      ]
    : [
        { key: "week", href: "/week", label: "Week", match: ["^/week"] },
        { key: "plan", href: "/plan", label: "Plan", match: ["^/plan", "^/week/[^/]+/plan"] },
        { key: "checkin", href: "/check-in", label: "Check-in", match: ["^/check-in"], count: dueCount },
        { key: "matters", href: "/matters", label: "Matters", match: ["^/matters"] },
        { key: "standings", href: "/standings", label: "Standings", match: ["^/standings"] },
      ];
  const account: NavItem = { key: "account", href: "/account", label: "Account", match: ["^/account"] };

  return (
    <div className="shell" data-collapsed={collapsed}>
      <header className="topbar">
        <Link href={home} aria-label="Thomas Philip Block Tracker, home">
          <Wordmark />
        </Link>
        <Link href="/account" aria-label="Account">
          <Avatar name={profile.display_name} />
        </Link>
      </header>

      <aside className="sidebar" aria-label="Sidebar">
        <div className="sidebar__head">
          <Link href={home} aria-label="Thomas Philip Block Tracker, home">
            <Wordmark tone="inverse" />
          </Link>
          <SidebarToggle variant="collapse" />
        </div>
        <div className="sidebar__scroll">
          <SidebarNav items={items} label="Main" />
          {lawyers.length ? (
            <nav className="sidebar__group" aria-label="Lawyers">
              <p className="sidebar__label sidebar__hide">Lawyers</p>
              {lawyers.map((l) => (
                <SidebarLink
                  key={l.id}
                  item={{ key: "account", href: `/admin/lawyers/${l.id}`, label: l.display_name, match: [`^/admin/lawyers/${l.id}`] }}
                >
                  <Avatar name={l.display_name} />
                </SidebarLink>
              ))}
            </nav>
          ) : null}
        </div>
        <div className="sidebar__foot">
          <SidebarToggle variant="expand" />
          <div className="sidebar__user">
            <Avatar name={profile.display_name} />
            <div className="sidebar__hide" style={{ minWidth: 0 }}>
              <div className="sidebar__user-name">{profile.display_name}</div>
              <div className="sidebar__user-role">{admin ? "Admin" : "Lawyer"}</div>
            </div>
          </div>
          <SidebarLink item={account} />
          <form action={signOut}>
            <button type="submit" className="sidebar__link sidebar__link--button" title="Sign out">
              <LogOut size={16} strokeWidth={1.6} />
              <span className="sidebar__hide">Sign out</span>
            </button>
          </form>
        </div>
      </aside>

      <div className="shell__main">{children}</div>
      {/* The account page is reached from the avatar on a phone, so the tab bar keeps five items. */}
      <BottomNav items={items} />
    </div>
  );
}
