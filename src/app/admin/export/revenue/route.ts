import { REVENUE_EXPORT_HEADER, exportFileName, revenueExportRow } from "@/lib/admin-export";
import { getSession } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { listRevenueForExport } from "@/lib/enquiries";
import { todayInMalaysia } from "@/lib/format";

export const dynamic = "force-dynamic";

const NEVER_CACHED = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } as const;
const PLAIN = { ...NEVER_CACHED, "Content-Type": "text/plain; charset=utf-8" } as const;

/** Every entry of confirmed revenue, voided ones included and marked. Refused without a current session. */
export async function GET(): Promise<Response> {
  const session = await getSession();
  if (!session) return new Response("Sign in to the pipeline to download this file.\n", { status: 401, headers: PLAIN });

  let csv: string;
  try {
    csv = toCsv(REVENUE_EXPORT_HEADER, (await listRevenueForExport()).map(revenueExportRow));
  } catch (error) {
    console.error("[admin] revenue export failed:", error);
    return new Response("The file could not be prepared. Nothing was changed. Try again shortly.\n", { status: 500, headers: PLAIN });
  }

  return new Response(csv, {
    headers: {
      ...NEVER_CACHED,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName("revenue", todayInMalaysia())}"`,
    },
  });
}
