"use client";

import Form from "next/form";
import { useId, useState } from "react";

/**
 * The search box and stage picker above the list of enquiries. It is an ordinary GET form: the filter lives
 * in the address (?q=...&stage=...), so it can be bookmarked and it works with JavaScript switched off.
 *
 * The two fields follow the address. When the filter changes by any route (the form, the "clear" link, the
 * back button) they show the filter in force, without being rebuilt, so the keyboard focus stays put.
 */
export function FilterForm({
  search,
  stage,
  stages,
  className,
}: {
  search: string;
  stage: string;
  stages: readonly { id: string; label: string }[];
  className?: string;
}) {
  const id = useId();
  const [values, setValues] = useState({ search, stage });
  const [inForce, setInForce] = useState({ search, stage });
  if (inForce.search !== search || inForce.stage !== stage) {
    setInForce({ search, stage });
    setValues({ search, stage });
  }

  return (
    <Form action="/admin" scroll={false} className={className} role="search" aria-label="Filter enquiries">
      <div className="field">
        <label htmlFor={`${id}-q`}>Search firm, person, email or reference</label>
        <input
          id={`${id}-q`}
          name="q"
          type="search"
          className="input"
          maxLength={100}
          autoComplete="off"
          value={values.search}
          onChange={(event) => setValues((current) => ({ ...current, search: event.target.value }))}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-stage`}>Stage</label>
        <select
          id={`${id}-stage`}
          name="stage"
          className="select"
          value={values.stage}
          onChange={(event) => setValues((current) => ({ ...current, stage: event.target.value }))}
        >
          <option value="">All stages</option>
          {stages.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="button button--quiet">
        Apply filter
      </button>
    </Form>
  );
}
