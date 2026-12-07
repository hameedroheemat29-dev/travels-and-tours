/**
 * Canonical site origin, server-side only.
 *
 * Vercel exposes the production domain to the build, so metadata, the sitemap
 * and robots.txt follow wherever this is actually deployed instead of pointing
 * at a domain that may not be live. NEXT_PUBLIC_SITE_URL wins when a real
 * custom domain is attached.
 */
export const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "https://lumenportrait.ng");
