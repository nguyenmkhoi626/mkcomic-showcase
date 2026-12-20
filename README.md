# MKComic — Modern Comic Web Reader & Studio Architecture

> **Live Demo:** https://read-mkcomic.pages.dev  
> **Edition:** Public Showcase (Frontend Reader & Architecture Reference)

MKComic is a high-performance, zero-cost static web comic platform built for **Manga, Manhwa (Webtoon), Manhua, and Vietnamese Original Comics**, powered by **Cloudflare Pages** and **Supabase**.

---

## Key Highlights

- **Ultra-Fast Static Edge Delivery (0đ Hosting):** Deployed on Cloudflare Pages with immutable WebP edge caching (`max-age=31536000`) and zero-CLS `width`/`height` image rendering.
- **Smart Reading Modes:** Supports seamless vertical Webtoon scrolling (`800px` 1:1 native PC sharpness) and single-page Manga mode with `IntersectionObserver` smart preloading (`1600px` ahead).
- **Edition Tabs (Original & Fanmade):** Cleanly separates official translated chapters and custom Fanmade continuation chapters per series.
- **Cloud Community Engine (Supabase):** Google OAuth sign-in, nested comments with edit/reply/likes, 1–5 star ratings, 30-second qualified view counting, and real-time cloud bookmarks.
- **Instant Remote Maintenance Mode:** Toggle site maintenance live via Supabase (`mk_site_status`) with SHA-256 owner preview bypass — zero redeploy required.
- **Hardened Security Headers:** Strict CSP, `X-Frame-Options: DENY`, `Cross-Origin-Resource-Policy: same-origin`, and PostgreSQL Row-Level Security (RLS) triggers.

---

## Architecture Overview

```text
[ Local AI Studio (Private Core) ]
        │  PDF -> Adaptive WebP + Metadata JSON
        ▼
[ Incremental Publisher ] ──► [ Cloudflare Pages (Static Edge CDN) ]
                                        │
                                        ▼
                             [ MKComic Web Reader ] ◄──► [ Supabase Auth / Comments / Status ]
```

### What's Included in This Public Showcase
- `web_reader_lite/` — Clean Vanilla HTML/CSS/JS frontend reader (zero framework bloat, mobile-first).
- `configs/web_config.example.json` — Sanitized configuration template.
- `sql/` — Supabase PostgreSQL schema & Row-Level Security (RLS) setup scripts.

### Private Core Modules (Not Included)
The following proprietary modules are maintained separately in the private core repository:
- AI Context-Aware Translation & Multi-Source Lore/Wiki Research Engine
- Manhwa Visual Style Cloning (43 Vietnamese Typography Archetypes) & Distance-Transform Bubble Splitter
- Anti-Scrape Image Shield (16px-Aligned Strip Scrambling & Canvas Unscrambler)
- Local FastAPI Admin Dashboard & Automated Quota Guard

---

## License

Copyright © MKComic. Shared for portfolio and architectural showcase purposes.
