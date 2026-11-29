import { requireProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Streams a fee agreement PDF. Access is decided by row level security: the matter
 * is only returned to admin and to the lawyer who owns it. The file itself is read
 * with the service role, because the storage bucket is private.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireProfile();
  const { id } = await params;
  const supabase = await createClient();
  const { data: matter } = await supabase.from("matters").select("fee_file_path, fee_file_name").eq("id", id).maybeSingle();
  if (!matter?.fee_file_path) return new Response("Not found", { status: 404 });

  const { data, error } = await createAdminClient().storage.from("fee-agreements").download(matter.fee_file_path);
  if (error || !data) return new Response("Not found", { status: 404 });

  const name = (matter.fee_file_name ?? "fee-agreement.pdf").replace(/[^\w.\- ]+/g, "_");
  return new Response(await data.arrayBuffer(), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${name}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
