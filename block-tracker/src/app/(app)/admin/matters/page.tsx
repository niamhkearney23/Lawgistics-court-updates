import type { Metadata } from "next";
import Link from "next/link";
import { Avatar, Money } from "@/components/ui/primitives";
import { PageHeading } from "@/components/ui/PageHeading";
import { requireAdmin } from "@/lib/auth";
import { fetchLawyers, fetchMatters, fetchMilestones } from "@/lib/data";
import { dueLabel } from "@/lib/fees.ts";
import { klToday } from "@/lib/dates.ts";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Matters" };
export const dynamic = "force-dynamic";

type Search = { q?: string; lawyer?: string; status?: string };

export default async function MattersPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin();
  const { q = "", lawyer = "", status = "open" } = await searchParams;
  const supabase = await createClient();
  const [matters, milestones, lawyers] = await Promise.all([fetchMatters(supabase), fetchMilestones(supabase), fetchLawyers(supabase)]);
  const today = klToday();
  const nameOf = new Map(lawyers.map((l) => [l.id, l.display_name]));

  const needle = q.trim().toLowerCase();
  const shown = matters.filter(
    (m) =>
      (status === "all" || m.status === status) &&
      (!lawyer || (lawyer === "none" ? m.lawyer_id === null : m.lawyer_id === lawyer)) &&
      (!needle || [m.matter_no, m.title, m.client ?? ""].some((v) => v.toLowerCase().includes(needle))),
  );

  const summary = (id: string) => {
    const mine = milestones.filter((x) => x.matter_id === id);
    const open = mine.filter((x) => !x.completed_on);
    const next = open.filter((x) => x.due_date).sort((a, b) => a.due_date!.localeCompare(b.due_date!))[0];
    return {
      total: mine.reduce((n, x) => n + x.fee_amount, 0),
      open: open.length,
      next: next?.due_date ?? null,
    };
  };

  return (
    <main className="page">
      <PageHeading
        eyebrow="Admin"
        title="Matters"
        lede="The register of files. Due dates come from Core Matter and fees from each fee agreement."
      >
        <div className="row">
          <Link className="btn btn--quiet" href="/admin/import">
            Import due dates
          </Link>
          <Link className="btn" href="/admin/matters/new">
            New matter
          </Link>
        </div>
      </PageHeading>

      <form className="filters" method="get" role="search" aria-label="Filter matters">
        <div className="field filters__q">
          <label htmlFor="q">Search</label>
          <input id="q" name="q" className="input" defaultValue={q} placeholder="Matter no, title or client" />
        </div>
        <div className="field">
          <label htmlFor="lawyer">Lawyer</label>
          <select id="lawyer" name="lawyer" className="select" defaultValue={lawyer}>
            <option value="">All lawyers</option>
            <option value="none">Unassigned</option>
            {lawyers.map((l) => (
              <option key={l.id} value={l.id}>
                {l.display_name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" name="status" className="select" defaultValue={status}>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
            <option value="all">All</option>
          </select>
        </div>
        <button type="submit" className="btn btn--quiet">
          Filter
        </button>
      </form>

      <section className="section section--ink" aria-label="Matters">
        <div className="section__head">
          <h2>{shown.length} {shown.length === 1 ? "matter" : "matters"}</h2>
          <span className="section__meta">{matters.length} in the register</span>
        </div>
        {shown.length === 0 ? (
          <div className="empty" style={{ paddingTop: 0 }}>
            <strong>{matters.length === 0 ? "No matters yet" : "No matters match"}</strong>
            <p>
              {matters.length === 0 ? (
                <>
                  Start with{" "}
                  <Link className="link" href="/admin/import">
                    an import from Core Matter
                  </Link>{" "}
                  or add one by hand.
                </>
              ) : (
                "Try a different search or filter."
              )}
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col"><span className="eyebrow">Matter</span></th>
                  <th scope="col" className="hide-c2"><span className="eyebrow">Lawyer</span></th>
                  <th scope="col" className="r hide-c1"><span className="eyebrow">Fees in agreement</span></th>
                  <th scope="col" className="r hide-c3"><span className="eyebrow">Open</span></th>
                  <th scope="col" className="r"><span className="eyebrow">Next due</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => {
                  const s = summary(m.id);
                  const overdue = s.next !== null && s.next < today;
                  return (
                    <tr key={m.id}>
                      <td>
                        <Link className="matterlink" href={`/admin/matters/${m.id}`}>
                          <span className="mono">{m.matter_no}</span>
                          <span className="secondary small">{[m.title, m.client].filter(Boolean).join(" · ") || "No title"}</span>
                        </Link>
                      </td>
                      <td className="hide-c2">
                        {m.lawyer_id ? (
                          <span className="table__name">
                            <Avatar name={nameOf.get(m.lawyer_id) ?? "?"} />
                            {nameOf.get(m.lawyer_id) ?? "Unknown"}
                          </span>
                        ) : (
                          <span className="muted">Unassigned</span>
                        )}
                      </td>
                      <td className="r hide-c1">
                        {s.total > 0 ? <Money value={s.total} flat compact /> : <span className="muted">None</span>}
                        {m.fee_file_path ? <span className="tag">PDF</span> : null}
                      </td>
                      <td className="r hide-c3">{s.open}</td>
                      <td className={overdue ? "r is-negative" : "r"}>{s.next ? dueLabel(s.next, today) : <span className="muted">None</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
