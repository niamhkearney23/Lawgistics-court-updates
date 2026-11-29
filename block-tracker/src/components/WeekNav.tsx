"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Option = { monday: string; label: string };

type Props = {
  /** Path prefix; the Monday is appended, e.g. "/week/". */
  basePath: string;
  /** Optional suffix after the Monday, e.g. "/plan". */
  suffix?: string;
  monday: string;
  options: Option[];
  prev: string;
  next: string | null;
};

/** Previous, next and a jump list for historical weeks. */
export function WeekNav({ basePath, suffix = "", monday, options, prev, next }: Props) {
  const router = useRouter();
  const href = (m: string) => `${basePath}${m}${suffix}`;
  return (
    <nav className="weeknav" aria-label="Week">
      <Link className="btn btn--icon btn--sm" href={href(prev)} aria-label="Previous week">
        <ChevronLeft size={16} />
      </Link>
      <label className="visually-hidden" htmlFor="week-select">
        Jump to week
      </label>
      <select id="week-select" className="weeknav__select" value={monday} onChange={(e) => router.push(href(e.target.value))}>
        {options.map((o) => (
          <option key={o.monday} value={o.monday}>
            {o.label}
          </option>
        ))}
      </select>
      <Link
        className="btn btn--icon btn--sm"
        href={next ? href(next) : href(monday)}
        aria-label="Next week"
        aria-disabled={next ? undefined : true}
        tabIndex={next ? undefined : -1}
      >
        <ChevronRight size={16} />
      </Link>
    </nav>
  );
}
