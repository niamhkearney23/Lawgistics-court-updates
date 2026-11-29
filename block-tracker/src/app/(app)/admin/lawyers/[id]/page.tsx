import { redirect } from "next/navigation";
import { currentMonday } from "@/lib/dates.ts";

export const dynamic = "force-dynamic";

export default async function LawyerIndex({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/admin/lawyers/${(await params).id}/${currentMonday()}`);
}
