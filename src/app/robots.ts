import type { MetadataRoute } from "next";

/** Not launched yet, so search engines stay out. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
