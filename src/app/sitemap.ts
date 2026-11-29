import type { MetadataRoute } from "next";
import { siteUrl } from "@/content/site";

/** The pages meant to be found: the five public pages and the privacy notice. */
const PATHS = ["/", "/pilot", "/os", "/about", "/discuss", "/privacy"] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return PATHS.map((path) => ({ url: `${base}${path}` }));
}
