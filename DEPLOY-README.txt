WABILLAHI TAOFEEQ MOBOLUWADURO TRAVELS AND TOURS — READY-TO-DEPLOY SITE
=====================================================================

This ZIP contains the complete, production-built static website
(Next.js 16 static export). Type-check and production build both passed.

WHAT'S INSIDE
  index.html          → Page 1: landing (booking widget, destinations,
                        packages, services, contact & support, FAQ)
  account/index.html  → Page 2: login / registration + My Bookings
  images/             → all site imagery
  _next/              → compiled CSS / JS / fonts (hashed, cache-friendly)
  icon.svg, 404.html  → favicon and not-found page

HOW TO DEPLOY (any static host — no server, no database, no env vars)
  1. Extract this ZIP.
  2. Upload ALL extracted files (index.html must sit at the web root)
     to your host: cPanel/public_html, Netlify Drop, Cloudflare Pages,
     GitHub Pages, S3, Vercel (as static output), etc.
  3. Done. Both pages work: / and /account/

NOTES
  - This is a frontend demo: accounts, bookings and support messages are
    stored in each visitor's browser (localStorage). No backend required.
  - Phone numbers, emails and the office address are placeholders.
    To change them, edit src/lib/site.ts in the source project and rebuild.
  - Do not rename or move files inside _next/ — paths are hashed.

Build verified: TypeScript (tsc --noEmit) PASSED · next build PASSED
Routes exported: / · /account · /404 · /icon.svg
