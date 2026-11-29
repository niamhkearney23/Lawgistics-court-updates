"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, CircleCheck, KeyRound, LayoutDashboard, ListTodo, SlidersHorizontal, UserRound, Users } from "lucide-react";

const ICONS = {
  week: CalendarDays,
  plan: ListTodo,
  checkin: CircleCheck,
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

export function TopNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const current = currentKey(pathname, items);
  return (
    <nav className="topbar__nav" aria-label="Main">
      {items.map((item) => (
        <Link key={item.key} href={item.href} className="navlink" aria-current={item.key === current ? "page" : undefined}>
          {item.label}
          {item.count ? (
            <span className="navlink__count" aria-label={`${item.count} due`}>
              {item.count}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

export function BottomNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const current = currentKey(pathname, items);
  return (
    <nav className="bottomnav" aria-label="Main">
      {items.map((item) => {
        const Icon = ICONS[item.key];
        return (
          <Link key={item.key} href={item.href} className="bottomnav__item" aria-current={item.key === current ? "page" : undefined}>
            <span className="bottomnav__icon">
              <Icon size={22} strokeWidth={1.75} />
              {item.count ? (
                <span className="bottomnav__count" aria-label={`${item.count} due`}>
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
      {children ?? <Icon size={18} strokeWidth={1.75} />}
      <span className="sidebar__hide">{item.label}</span>
    </Link>
  );
}
