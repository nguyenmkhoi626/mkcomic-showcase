-- ============================================================
-- Manga Auto Studio v2.2 — Supabase Free Tier Schema (500 MB)
-- Hướng dẫn: Copy toàn bộ file này dán vào Supabase SQL Editor -> bấm Run 1 lần duy nhất.
-- ============================================================

create table if not exists public.manga_series (
  manga_id text primary key,
  title_vi text not null,
  title_original text default '',
  setting_and_tone text default '',
  cover_url text default '',
  chapter_count integer default 0,
  latest_chapter text default '',
  updated_at timestamptz default now()
);

create table if not exists public.manga_chapters (
  id text primary key,
  manga_id text not null references public.manga_series(manga_id) on delete cascade,
  chap_slug text not null,
  chap_label text not null,
  page_count integer default 0,
  summary_vi text default '',
  dialogue_plain text default '',
  pages_json jsonb default '[]'::jsonb,
  updated_at timestamptz default now()
);

create index if not exists idx_manga_chapters_manga_id on public.manga_chapters(manga_id);

-- Cho phép đọc công khai (chỉ đọc) từ Web Reader; chỉ Service Role Key mới được ghi
alter table public.manga_series enable row level security;
alter table public.manga_chapters enable row level security;

drop policy if exists "Public read series" on public.manga_series;
create policy "Public read series" on public.manga_series for select using (true);

drop policy if exists "Public read chapters" on public.manga_chapters;
create policy "Public read chapters" on public.manga_chapters for select using (true);
