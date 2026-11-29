import type { Metadata } from "next";
import Link from "next/link";
import { MatterForm } from "@/components/matters/MatterForm";
import { PageHeading } from "@/components/ui/PageHeading";
import { requireAdmin } from "@/lib/auth";
import { fetchLawyers } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "New matter" };

export default async function NewMatterPage() {
  await requireAdmin();
  const lawyers = (await fetchLawyers(await createClient())).filter((l) => l.active);
  return (
    <main className="page page--medium">
      <PageHeading
        eyebrow={
          <span className="crumbs">
            <Link href="/admin/matters">Matters</Link>
            <span aria-hidden="true">/</span>
            <span>New</span>
          </span>
        }
        title="New matter"
        lede="Create the file first, then add its fee agreement and milestones on the next screen."
      />
      <section className="section section--ink">
        <MatterForm lawyers={lawyers} />
      </section>
    </main>
  );
}
