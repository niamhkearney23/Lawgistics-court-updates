import "server-only";
import { siteUrl } from "@/content/site";

/**
 * Optional ping when a new enquiry is saved. NOT CONNECTED until ENQUIRY_WEBHOOK_URL is set to a Teams,
 * Slack or automation webhook.
 *
 * The message carries the reference and a link to the pipeline, never the person's name, email or message:
 * their details stay in the database, behind sign-in. A failure here is logged and ignored, because the
 * enquiry is already safely saved by the time this runs.
 */
export async function notifyNewEnquiry(reference: string): Promise<void> {
  const target = process.env.ENQUIRY_WEBHOOK_URL;
  if (!target) return;
  try {
    const url = new URL(target);
    if (url.protocol !== "https:") throw new Error("ENQUIRY_WEBHOOK_URL must be an https address.");
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: `New enquiry ${reference} on the Lawgistics practice site. Read it in the pipeline: ${siteUrl()}/admin` }),
      signal: AbortSignal.timeout(2500),
      redirect: "error",
    });
    if (!response.ok) throw new Error(`webhook answered ${response.status}`);
  } catch (error) {
    console.error("[notify] new-enquiry ping failed:", error instanceof Error ? error.message : error);
  }
}
