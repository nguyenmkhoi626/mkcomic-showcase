# MKComic — Zero-Cost Static Manga & Webtoon Reader Architecture

> **Live Demo:** https://...( Hidden )
> **Edition:** Public Showcase (Frontend Reader, SQL Schemas & Learning Reference)

**MKComic** is a lightweight, zero-cost static web comic platform built for **Manga, Manhwa (Webtoon), Manhua, and Vietnamese Original Comics** using **Vanilla HTML/CSS/JS + Cloudflare Pages + Supabase**.

---

## What You Can Learn From This Repository

If you download this repository for study or research, you can inspect and learn:
1. **Framework-Free SPA Architecture (`web_reader_lite/app.js`):** Hash routing (`#/`, `#/manga/:id`, `#/read/:id/:chap`), mobile bottom navigation, local reading history, and search filtering with zero npm build steps.
2. **Zero-CLS Webtoon & Manga Reader:** Native `width`/`height` layout locking, `800px` 1:1 Webtoon PC crisp mode, single-page vs. continuous scroll modes, and `IntersectionObserver` smart preloading (`1600px` ahead).
3. **Edition Tabs (Original & Fanmade):** Cleanly separating official chapters and custom Fanmade chapters inside the same series.
4. **Supabase Cloud Community + Security (`web_reader_lite/community.js` & `sql/`):** Google OAuth sign-in, nested comments (reply / edit / like / delete), 1–5 star ratings, 30-second qualified view tracking, and PostgreSQL Row-Level Security (RLS) anti-spam triggers.
5. **Instant Remote Maintenance Mode:** Toggle maintenance live via Supabase (`mk_site_status`) with SHA-256 owner preview bypass (`?preview=...`) without redeploying static files.
6. **Edge Caching & Security Headers (`web_reader_lite/_headers`):** Strict Content Security Policy (CSP), `X-Frame-Options: DENY`, `Cross-Origin-Resource-Policy: same-origin`, and 1-year immutable edge cache for WebP media.

---

## Prerequisites to Run Your Own Instance

To run this public reader with your own comics, you will need:
1. **Your Own Comic Assets:** Chapter images converted to `.webp` plus static JSON files (`data/catalog.json`, `data/<manga_id>/info.json`, `data/<manga_id>/<chap_slug>.json`).
2. **A Free Supabase Project (Optional — for Login, Comments, Ratings & Live Maintenance):**
   - Create a project at [supabase.com](https://supabase.com).
   - Run the SQL files inside `sql/` in Supabase **SQL Editor** (`supabase_schema.sql` → `supabase_community.sql` → `supabase_comments_v2.sql` → `supabase_security_hardening.sql` → `supabase_maintenance.sql`).
   - Enable **Google Provider** under *Authentication → Providers* and configure your domain in *URL Configuration*.
3. **Configuration:** Copy `configs/web_config.example.json`, fill in your own `supabase_url` and `supabase_anon_key`, and expose them inside your `data/catalog.json`.
4. **Hosting (0đ):** Run locally with any static server (`python -m http.server 8080` inside `web_reader_lite/`), or deploy free to **Cloudflare Pages** via Wrangler CLI (`npx wrangler pages deploy`).

---

## Ideas You Can Extend & Add

- **Theme Switcher:** Add a Light / AMOLED Black reading theme toggle in `styles.css`.
- **Database Search & Pagination:** Replace static `catalog.json` with paginated Supabase queries when scaling past 500+ series.
- **Object Storage CDN:** Serve WebP images from Cloudflare R2 or Backblaze B2 when exceeding Cloudflare Pages' 20,000-file limit.
- **Custom Wiki / Lore Pages:** Build character, skill, and faction encyclopedia views from JSON profiles.

---

## Private Core Modules (Not Included in Public Edition)

The following proprietary studio modules are maintained separately in the private core repository:
- **AI Context-Aware Translation Pipeline** (multi-source Wiki/Lore researcher, character/pronoun consistency & quota guard)
- **Manhwa Visual Style Cloning Engine** (43 Vietnamese typography archetypes, pixel DNA color/glow extraction & Distance-Transform Figure-8 bubble splitter)
- **Anti-Scrape Image Shield** (16px-aligned strip scrambling, hashed filenames & RAM-recycling `<canvas>` renderer)
- **Local FastAPI Admin Studio** (one-click chapter runner, inline Wiki JSON editor, live cover manager & Vault v3 storage auditor)

---

## Contact for Full Private Core / Collaboration

Interested in the **full Private Core Studio**, technical collaboration, or licensing?  
Feel free to reach out via email:

📧 **Email:** `nguyenmkhoi626@gmail.com`

---

## License

Copyright © MKComic. This public edition is shared for educational, portfolio, and architectural research purposes.
