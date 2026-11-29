import type { MetadataRoute } from "next";
import { siteUrl } from "@/content/site";
import { indexingOpen } from "./release";

/**
 * While a blocking launch item is open (src/app/release.ts) the whole site is disallowed and the sitemap stays,
 * so it is ready the day the gate opens. After that everything public may be crawled. The pipeline and the form's
 * confirmation page are always kept out.
 */
export default function robots(): MetadataRoute.Robots {
  const kept = ["/admin", "/discuss/received"];
  return {
    rules: indexingOpen() ? { userAgent: "*", allow: "/", disallow: kept } : { userAgent: "*", disallow: ["/", ...kept] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
