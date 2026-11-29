import "server-only";
import { query } from "@/lib/db";

/**
 * Fixed-window counters kept in Postgres, so the limit holds across serverless instances.
 * `bucket` must already be opaque (see opaqueKey): raw IP addresses are never stored.
 */
export async function hit(bucket: string, windowSeconds: number): Promise<number> {
  const rows = await query<{ hits: number }>(
    `INSERT INTO rate_limits (bucket, window_start)
     VALUES ($1, to_timestamp(floor(extract(epoch FROM now()) / $2) * $2))
     ON CONFLICT (bucket, window_start) DO UPDATE SET hits = rate_limits.hits + 1
     RETURNING hits`,
    [bucket, windowSeconds],
  );
  // Old windows are useless; clear them out now and then rather than running a scheduled job.
  if (Math.random() < 0.02) {
    await query(`DELETE FROM rate_limits WHERE window_start < now() - interval '2 days'`).catch(() => undefined);
  }
  return Number(rows[0]?.hits ?? 1);
}

/** Reads the current count without adding to it. */
export async function peek(bucket: string, windowSeconds: number): Promise<number> {
  const rows = await query<{ hits: number }>(
    `SELECT hits FROM rate_limits
     WHERE bucket = $1 AND window_start = to_timestamp(floor(extract(epoch FROM now()) / $2) * $2)`,
    [bucket, windowSeconds],
  );
  return Number(rows[0]?.hits ?? 0);
}
