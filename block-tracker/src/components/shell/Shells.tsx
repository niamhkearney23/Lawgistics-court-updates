import Link from "next/link";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { signOut } from "@/app/actions";
import type { Profile } from "@/lib/auth";
import { Avatar } from "@/components/ui/primitives";
import { Wordmark } from "@/components/ui/Wordmark";
import { BottomNav, SidebarLink, TopNav, type NavItem } from "./nav";
import { SidebarToggle } from "./SidebarToggle";

function SignOutButton({ compact = false }: { compact?: boolean }) {
  return (
    <form action={signOut}>
      {compact ? (
        <button type="submit" className="sidebar__link sidebar__link--button" title="Sign out">
          <LogOut size={17} strokeWidth={1.75} />
          <span className="sidebar__hide">Sign out</span>
        </button>
      ) : (
        <button type="submit" className="btn btn--ghost btn--sm">
          Sign out
        </button>
      )}
    </form>
  );
}

export function LawyerShell({ profile, dueCount, children }: { profile: Profile; dueCount: number; children: ReactNode }) {
  const items: NavItem[] = [
    { key: "week", href: "/week", label: "Week", match: ["^/week"] },
    { key: "plan", href: "/plan", label: "Plan", match: ["^/plan", "^/week/[^/]+/plan"] },
    { key: "checkin", href: "/check-in", label: "Check-in", match: ["^/check-in"], count: dueCount },
    { key: "account", href: "/account", label: "Account", match: ["^/account"] },
  ];
  return (
    <>
      <header className="topbar">
        <div className="topbar__inner">
          <Link href="/week" aria-label="Lawgistics OS Block Tracker, home">
            <Wordmark layout="inline" />
          </Link>
          <TopNav items={items} />
          <div className="topbar__end">
            <span className="topbar__name">{profile.display_name}</span>
            <Link href="/account" aria-label="Account">
              <Avatar name={profile.display_name} />
            </Link>
          </div>
        </div>
      </header>
      <div className="shell__main">{children}</div>
      <BottomNav items={items} />
    </>
  );
}

export function AdminShell({
  profile,
  lawyers,
  collapsed,
  children,
}: {
  profile: Profile;
  lawyers: Profile[];
  collapsed: "true" | "false" | "auto";
  children: ReactNode;
}) {
  const items: NavItem[] = [
    { key: "overview", href: "/admin", label: "Overview", match: ["^/admin/week", "^/admin$"] },
    { key: "settings", href: "/admin/settings", label: "Settings", match: ["^/admin/settings"] },
    { key: "users", href: "/admin/users", label: "Accounts", match: ["^/admin/users"] },
  ];
  const account: NavItem = { key: "password", href: "/account", label: "Password", match: ["^/account"] };
  const mobile: NavItem[] = [...items, { key: "account", href: "/account", label: "Account", match: ["^/account"] }];

  return (
    <div className="adminshell" data-collapsed={collapsed}>
      <header className="topbar">
        <div className="topbar__inner">
          <Link href="/admin" aria-label="Lawgistics OS Block Tracker, home">
            <Wordmark />
          </Link>
          <div className="topbar__end">
            <Link href="/account" aria-label="Account">
              <Avatar name={profile.display_name} />
            </Link>
          </div>
        </div>
      </header>

      <aside className="sidebar" aria-label="Sidebar">
        <div className="sidebar__head">
          <Link href="/admin" aria-label="Lawgistics OS Block Tracker, home">
            <Wordmark tone="inverse" />
          </Link>
          <SidebarToggle variant="collapse" />
        </div>
        <div className="sidebar__scroll">
          <nav className="sidebar__group" aria-label="Main">
            {items.map((item) => (
              <SidebarLink key={item.key} item={item} />
            ))}
          </nav>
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
              <div className="sidebar__user-role">Admin</div>
            </div>
          </div>
          <SidebarLink item={account} />
          <SignOutButton compact />
        </div>
      </aside>

      <div className="shell__main">{children}</div>
      <BottomNav items={mobile} />
    </div>
  );
}

export { SignOutButton };
