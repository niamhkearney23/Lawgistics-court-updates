"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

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

export function WeekPicker({ basePath, suffix = "", monday, options, prev, next }: Props) {
  const router = useRouter();
  const href = (m: string) => `${basePath}${m}${suffix}`;
  return (
    <nav className="weekpicker" aria-label="Week">
      <Link className="button button--quiet weekpicker__step" href={href(prev)} aria-label="Previous week">
        <span aria-hidden="true">&larr;</span>
      </Link>
      <label className="visually-hidden" htmlFor="week-select">
        Choose a week
      </label>
      <select
        id="week-select"
        className="select weekpicker__select"
        value={monday}
        onChange={(e) => router.push(href(e.target.value))}
      >
        {options.map((o) => (
          <option key={o.monday} value={o.monday}>
            {o.label}
          </option>
        ))}
      </select>
      <Link
        className="button button--quiet weekpicker__step"
        href={next ? href(next) : href(monday)}
        aria-label="Next week"
        aria-disabled={next ? undefined : true}
        tabIndex={next ? undefined : -1}
      >
        <span aria-hidden="true">&rarr;</span>
      </Link>
    </nav>
  );
}
