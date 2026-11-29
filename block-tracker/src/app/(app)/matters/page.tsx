import type { Metadata } from "next";
import { DecideRows } from "@/components/matters/DecideRows";
import { MilestoneRows } from "@/components/matters/MilestoneRows";
import { PageHeading } from "@/components/ui/PageHeading";
import { Money } from "@/components/ui/primitives";
import { requireLawyer } from "@/lib/auth";
import { fetchMatters, fetchMilestones } from "@/lib/data";
import {
  currentMonday,
  klToday,
  mondayOf,
  formatWeekRange,
} from "@/lib/dates.ts";
import { triage, weekFees, withMatters, type DueItem } from "@/lib/fees.ts";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Matters" };
export const dynamic = "force-dynamic";

export default async function MyMattersPage() {
  const profile = await requireLawyer();
  const supabase = await createClient();
  const [matters, milestones] = await Promise.all([
    fetchMatters(supabase),
    fetchMilestones(supabase),
  ]);
  const today = klToday();
  const monday = currentMonday();
  const items = withMatters(milestones, matters);

  const sorted = triage(items, monday, today);
  const overdue = sorted.earns.filter(
    (i) => i.due_date !== null && i.due_date < today,
  );
  const week = weekFees(items, monday, 0);
  const dueNow = sorted.earns.filter((i) => !overdue.includes(i));
  const later: DueItem[] = items
    .filter(
      (i) =>
        !i.completed_on &&
        i.decision !== "delegate" &&
        i.due_date &&
        mondayOf(i.due_date) > monday,
    )
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
    .slice(0, 12);
  const noDate = items.filter((i) => !i.completed_on && !i.due_date);

  return (
    <main className="page page--medium">
      <PageHeading
        eyebrow={profile.display_name}
        title="Matters"
        lede={`${matters.filter((m) => m.status === "open").length} open files. Complete a milestone when its work is done and its fee counts towards the week.`}
      />

      {overdue.length ? (
        <section
          className="section section--ink"
          aria-labelledby="overdue-heading"
        >
          <div className="section__head">
            <h2 id="overdue-heading">Overdue</h2>
            <span className="section__meta">{overdue.length}</span>
          </div>
          <MilestoneRows items={overdue} today={today} />
        </section>
      ) : null}

      <section
        className={overdue.length ? "section" : "section section--ink"}
        aria-labelledby="due-heading"
      >
        <div className="section__head">
          <h2 id="due-heading">Due this week</h2>
          <span className="section__meta">{formatWeekRange(monday)}</span>
        </div>
        <MilestoneRows
          items={dueNow}
          today={today}
          empty="Nothing else is due this week."
        />
      </section>

      {sorted.decide.length ? (
        <section className="section" aria-labelledby="decide-heading">
          <div className="section__head">
            <h2 id="decide-heading">No fee: decide</h2>
            <span className="section__meta">{sorted.decide.length}</span>
          </div>
          <p className="secondary small">
            A deadline with no fee takes a block and earns nothing. Do it, move
            it, or hand it on.
          </p>
          <DecideRows items={sorted.decide} today={today} />
        </section>
      ) : null}

      {week.completed.length ? (
        <section className="section" aria-labelledby="done-heading">
          <div className="section__head">
            <h2 id="done-heading">Completed this week</h2>
            <span className="section__meta num">
              <Money value={week.earned} flat compact /> earned
            </span>
          </div>
          <MilestoneRows items={week.completed} today={today} />
        </section>
      ) : null}

      {later.length ? (
        <section className="section" aria-labelledby="later-heading">
          <div className="section__head">
            <h2 id="later-heading">Coming up</h2>
          </div>
          <MilestoneRows items={later} today={today} />
        </section>
      ) : null}

      {noDate.length ? (
        <section className="section" aria-labelledby="nodate-heading">
          <div className="section__head">
            <h2 id="nodate-heading">No due date</h2>
          </div>
          <MilestoneRows items={noDate} today={today} />
        </section>
      ) : null}

      <section className="section" aria-labelledby="files-heading">
        <div className="section__head">
          <h2 id="files-heading">Your files</h2>
          <span className="section__meta">{matters.length}</span>
        </div>
        {matters.length === 0 ? (
          <p className="secondary small">
            No files are assigned to you yet. The admin loads them from Core
            Matter.
          </p>
        ) : (
          <ul className="ms-list">
            {matters.map((m) => {
              const mine = milestones.filter((x) => x.matter_id === m.id);
              const open = mine.filter((x) => !x.completed_on).length;
              const fees = mine.reduce((n, x) => n + x.fee_amount, 0);
              return (
                <li key={m.id} className="ms ms--file">
                  <div className="ms__what">
                    <span className="ms__no mono">{m.matter_no}</span>
                    <span className="ms__desc">{m.title || "No title"}</span>
                    {m.client ? (
                      <span className="ms__sub">{m.client}</span>
                    ) : null}
                  </div>
                  <div className="ms__due">{open} open</div>
                  <div className="ms__fee num">
                    {fees > 0 ? (
                      <Money value={fees} flat compact />
                    ) : (
                      <span className="muted">No fees</span>
                    )}
                  </div>
                  <div className="ms__act">
                    {m.fee_file_path ? (
                      <a
                        className="link"
                        href={`/matters/${m.id}/agreement`}
                        target="_blank"
                        rel="noopener"
                      >
                        Fee agreement
                      </a>
                    ) : (
                      <span className="muted small">No agreement</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
