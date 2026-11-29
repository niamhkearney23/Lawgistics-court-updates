import type { MetadataRoute } from "next";
import { siteUrl } from "@/content/site";

/** Everything public may be crawled. The pipeline and the form's confirmation page are kept out. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/discuss/received"],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
