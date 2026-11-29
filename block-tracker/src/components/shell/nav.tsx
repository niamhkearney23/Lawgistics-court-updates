"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, CircleCheck, FolderOpen, KeyRound, LayoutDashboard, ListOrdered, ListTodo, SlidersHorizontal, UserRound, Users } from "lucide-react";

const ICONS = {
  week: CalendarDays,
  plan: ListTodo,
  checkin: CircleCheck,
  standings: ListOrdered,
  matters: FolderOpen,
  account: UserRound,
  overview: LayoutDashboard,
  settings: SlidersHorizontal,
  users: Users,
  password: KeyRound,
} as const;

export type NavItem = {
  key: keyof typeof ICONS;
  href: string;
  label: string;
  /** Regular expression sources that mark this item as current. */
  match: string[];
  count?: number;
};

/** Each match is a regular expression source. The longest match wins, so /week/x/plan selects Plan. */
function matchLength(pathname: string, item: NavItem) {
  let best = -1;
  for (const source of item.match) {
    const hit = new RegExp(source).exec(pathname);
    if (hit && hit[0].length > best) best = hit[0].length;
  }
  return best;
}

function isCurrent(pathname: string, item: NavItem) {
  return matchLength(pathname, item) >= 0;
}

function currentKey(pathname: string, items: NavItem[]) {
  let key: NavItem["key"] | null = null;
  let best = -1;
  for (const item of items) {
    const len = matchLength(pathname, item);
    if (len > best) {
      best = len;
      key = item.key;
    }
  }
  return key;
}

export function BottomNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const current = currentKey(pathname, items);
  return (
    <nav className="tabbar" aria-label="Main">
      {items.map((item) => {
        const Icon = ICONS[item.key];
        return (
          <Link key={item.key} href={item.href} className="tabbar__item" aria-current={item.key === current ? "page" : undefined}>
            <span className="tabbar__icon">
              <Icon size={22} />
              {item.count ? (
                <span className="tabbar__count" aria-label={`${item.count} due`}>
                  {item.count}
                </span>
              ) : null}
            </span>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function SidebarLink({ item, children }: { item: NavItem; children?: React.ReactNode }) {
  const pathname = usePathname();
  const Icon = ICONS[item.key];
  return (
    <Link href={item.href} className="sidebar__link" aria-current={isCurrent(pathname, item) ? "page" : undefined} title={item.label}>
      {children ?? <Icon size={16} strokeWidth={1.6} />}
      <span className="sidebar__hide">{item.label}</span>
      {item.count ? (
        <span className="sidebar__count sidebar__hide" aria-label={`${item.count} due`}>
          {item.count}
        </span>
      ) : null}
    </Link>
  );
}

/** Sidebar links for a set where the longest match wins (Week vs Plan). */
export function SidebarNav({ items, label }: { items: NavItem[]; label: string }) {
  const pathname = usePathname();
  const current = currentKey(pathname, items);
  return (
    <nav className="sidebar__group" aria-label={label}>
      {items.map((item) => {
        const Icon = ICONS[item.key];
        return (
          <Link key={item.key} href={item.href} className="sidebar__link" aria-current={item.key === current ? "page" : undefined} title={item.label}>
            <Icon size={16} strokeWidth={1.6} />
            <span className="sidebar__hide">{item.label}</span>
            {item.count ? (
              <span className="sidebar__count sidebar__hide" aria-label={`${item.count} due`}>
                {item.count}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
