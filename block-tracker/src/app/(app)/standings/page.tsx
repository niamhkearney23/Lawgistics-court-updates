import { redirect } from "next/navigation";
import { currentMonday } from "@/lib/dates.ts";

export const dynamic = "force-dynamic";

export default function StandingsIndex() {
  redirect(`/standings/${currentMonday()}`);
}
